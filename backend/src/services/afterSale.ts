import mongoose, { type ClientSession, Types } from "mongoose";
import { AppError } from "../middlewares/AppError.js";
import Order from "../models/orderModel.js";
import OrderDetail from "../models/orderDetailModel.js";
import History from "../models/orderStatusHistoryModel.js";
import Variant from "../models/productVariantModel.js";
import Image from "../models/productImageModel.js";
import Product from "../models/productModel.js";
import AfterSale, { RefundReference } from "../models/afterSaleModel.js";

export const exchangeReasons = [
  "Mặc chật, cần đổi size lớn hơn",
  "Mặc rộng, cần đổi size nhỏ hơn",
  "Chiều dài / form dáng chưa vừa vặn",
  "Muốn đổi sang màu sắc khác phù hợp hơn",
  "Đặt nhầm size hoặc nhầm màu khi thanh toán",
  "Shop giao nhầm size hoặc nhầm màu",
  "Khác",
] as const;

export const refundReasons = [
  "Sản phẩm bị lỗi đường may, rách hoặc hỏng khóa",
  "Sản phẩm bị ố bẩn, phai màu hoặc lỗi vải",
  "Giao sai mẫu sản phẩm đã đặt",
  "Thiếu sản phẩm hoặc thiếu phụ kiện đi kèm",
  "Chất liệu / kiểu dáng thực tế không đúng mô tả",
  "Sản phẩm hư hại trong quá trình vận chuyển",
  "Khác",
] as const;

export const reasons = [...new Set([...exchangeReasons, ...refundReasons])] as const;
export function validId(value: unknown) {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) throw new AppError("Mã không hợp lệ.", 400);
  return value;
}
export function field(value: unknown, label: string, max: number, required = true) {
  if (typeof value !== "string" || value.trim().length > max || (required && !value.trim())) throw new AppError(label, 400);
  return value.trim();
}
export function selection(body: Record<string, unknown>) {
  if (body.kind !== "exchange" && body.kind !== "refund") throw new AppError("Chọn hình thức xử lý.", 400);
  if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > 200) throw new AppError("Chọn ít nhất một dòng hàng.", 400);
  const seen = new Set<string>();
  const lines = body.lines.map(row => {
    const detail = validId(row?.detail);
    if (seen.has(detail) || !Number.isSafeInteger(row.quantity) || row.quantity < 1) throw new AppError("Dòng hàng trùng hoặc số lượng không hợp lệ.", 400);
    seen.add(detail);
    return { detail, quantity: Number(row.quantity), replacement: body.kind === "exchange" ? validId(row.replacement) : null };
  }).sort((a,b) => a.detail.localeCompare(b.detail));
  return { kind: body.kind, lines };
}

export function returnWindow(delivered: Date | null | undefined, now = Date.now()) {
  const deadline = delivered && Number.isFinite(+delivered) ? new Date(+delivered + 30 * 86400000) : null;
  return { deadline, withinWindow: !!delivered && !!deadline && now >= +delivered && now <= +deadline };
}

export async function context(orderId: string, user: Types.ObjectId, session: ClientSession | null = null) {
  const order = await Order.findOne({ _id: orderId, user_id: user }).session(session).lean();
  if (!order) throw new AppError("Không tìm thấy đơn hàng.", 404);
  const requests = await AfterSale.find({ order_id: orderId }).sort({ created_at: -1, _id: -1 }).session(session).lean();
  const delivered = order.delivered_at ?? order.completed_at ?? (order.order_status === "completed" ? (await History.findOne({ order_id: orderId, status: "completed" }).sort({ created_at: 1 }).session(session).lean())?.created_at : null);
  const { deadline, withinWindow } = returnWindow(delivered);
  const eligible = order.order_status === "completed" && withinWindow;
  const details = await OrderDetail.find({ order_id: orderId }).sort({ _id: 1 }).session(session).lean();
  const oldVariants = await Variant.find({ _id: { $in: details.map(d => d.product_variant_id).filter(id => id != null) } }).session(session).lean();
  const parent = (d: typeof details[number]) => d.product_id ?? oldVariants.find(v => v._id.equals(d.product_variant_id ?? null))?.product_id;
  const ids = details.map(parent).filter(id => id != null);
  const images = await Image.find({ product_id: { $in: ids } }).sort({ is_primary: -1, display_order: 1 }).session(session).lean();
  const visible = await Product.distinct("_id", { _id: { $in: ids }, status: true }).session(session);
  const variants = await Variant.find({ product_id: { $in: visible }, status: true, stock_quantity: { $gt: 0 } }).session(session).lean();
  const used = requests.filter(r => r.stage !== "rejected" || r.inspected_at).flatMap(r => r.lines);
  const subtotal = order.total_product_amount;
  const net = subtotal - (order.discount_amount ?? 0);
  const consistent = [subtotal, net, order.final_amount].every(n => Number.isSafeInteger(n) && n >= 0)
    && net <= subtotal && net <= order.final_amount && details.every(d => Number.isSafeInteger(d.quantity) && d.quantity > 0 && Number.isSafeInteger(d.price_at_buy) && d.price_at_buy >= 0)
    && details.reduce((sum,d) => sum + d.price_at_buy * d.quantity, 0) === subtotal;
  let gross = 0;
  // Cumulative allocation makes the sum exact in VND, including uneven coupons.
  const allocated = (n: number) => consistent && subtotal ? Number(BigInt(n) * BigInt(net) / BigInt(subtotal)) : 0;
  const lines = details.map(d => {
    const before = allocated(gross);
    gross += d.quantity * d.price_at_buy;
    const total = allocated(gross) - before;
    const taken = used.filter(l => l.detail.equals(d._id));
    const product = parent(d);
    const imagesForProduct = images.filter(i => i.product_id.equals(product ?? null));
    return { detail: d._id, variant: d.product_variant_id, product, name: d.product_name, sku: d.sku, size: d.size, color: d.color,
      image: (imagesForProduct.find(i => i.color === d.color) ?? imagesForProduct[0])?.image_url ?? "",
      purchase_price: d.price_at_buy, bought: d.quantity, available: d.product_variant_id ? Math.max(0,d.quantity - taken.reduce((s,l) => s + l.quantity,0)) : 0,
      unit: Math.floor(total / d.quantity), extra: total % d.quantity - taken.reduce((s,l) => s + l.extra_units,0),
      options: variants.filter(v => v.product_id.equals(product ?? null) && !v._id.equals(d.product_variant_id ?? null) && (v.sale_price ?? v.price) === d.price_at_buy)
        .map(v => ({ id: v._id, sku: v.sku, size: v.size, color: v.color, stock: v.stock_quantity })),
    };
  });
  const reason = !deadline ? "Thiếu thời điểm giao hàng đã xác minh."
    : !eligible ? (order.order_status !== "completed" ? "Đơn chưa hoàn thành." : "Đơn nằm ngoài thời hạn đổi/trả.")
    : !consistent ? "Cần đối soát giá trị đơn gốc."
    : !lines.some(l => l.available > 0) ? "Không còn số lượng đủ điều kiện đổi/trả." : null;
  return { deadline, reason, eligible: !reason, canRefund: order.payment_status === "success", lines, requests,
    instructions: process.env.RETURN_SHIPPING_INSTRUCTIONS?.trim() || "", reasons, exchangeReasons, refundReasons };
}
export function quote(ctx: Awaited<ReturnType<typeof context>>, input: ReturnType<typeof selection>) {
  if (!ctx.eligible || (input.kind === "refund" && !ctx.canRefund)) throw new AppError("Đơn chưa đủ điều kiện, hết hạn 30 ngày hoặc cần đối soát dữ liệu mua hàng.", 409);
  const requiredStock = new Map<string, number>();
  const lines = input.lines.map(row => {
    const original = ctx.lines.find(l => l.detail.toString() === row.detail);
    if (!original || row.quantity > original.available) throw new AppError("Số lượng còn được đổi/trả đã thay đổi.", 409);
    const option = original.options.find(v => v.id.toString() === row.replacement);
    if (row.replacement) {
      const needed = (requiredStock.get(row.replacement) ?? 0) + row.quantity;
      if (!option || option.stock < needed) throw new AppError("Biến thể đã hết tồn hoặc khác giá. Vui lòng chọn lại.", 409);
      requiredStock.set(row.replacement, needed);
    }
    const extra_units = Math.min(original.extra, row.quantity);
    return { detail: original.detail, variant: original.variant, product: original.product, name: original.name,
      size: original.size, color: original.color, image: original.image, sku: original.sku, replacement: option?.id,
      replacement_sku: option?.sku, replacement_label: option ? option.size + " / " + option.color : "", quantity: row.quantity,
      purchase_price: original.purchase_price, extra_units, amount: row.quantity * original.unit + extra_units };
  });
  return { lines, amount: input.kind === "refund" ? lines.reduce((sum,l) => sum+l.amount,0) : 0 };
}
export async function recordReference(reference: string, orderId: Types.ObjectId, session: ClientSession) {
  if (await Order.exists({ "refund.reference": reference }).session(session) || await RefundReference.exists({ _id: reference }).session(session)) throw new AppError("Mã giao dịch hoàn tiền đã được ghi nhận.", 409);
  await RefundReference.create([{ _id: reference, order_id: orderId }], { session });
}
