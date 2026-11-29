import { createHash } from "node:crypto";
import mongoose from "mongoose";
import type { NextFunction, Response } from "express";
import type { AuthRequest } from "../middlewares/authMiddleware.js";
import { AppError } from "../middlewares/AppError.js";
import Order from "../models/orderModel.js";
import AfterSale, { stages } from "../models/afterSaleModel.js";
import Variant from "../models/productVariantModel.js";
import Movement from "../models/inventoryMovementModel.js";
import { context, exchangeReasons, field, quote, recordReference, refundReasons, selection, validId } from "../services/afterSale.js";
import { readPagination } from "../services/listQuery.js";

type Handler = (req: AuthRequest) => Promise<unknown>;
const endpoint = (handler: Handler) => async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { res.json({ status: "success", data: await handler(req) }); }
  catch (err) {
    if (err instanceof mongoose.mongo.MongoServerError && err.code === 11000) return next(new AppError("Chứng từ hoặc yêu cầu đã được ghi nhận.", 409));
    next(err);
  }
};
export const getAfterSales = endpoint(req => context(validId(req.params.id), req.user!._id));
export const previewAfterSale = endpoint(async req => quote(await context(validId(req.params.id), req.user!._id), selection(req.body ?? {})));
export const createAfterSale = endpoint(async req => {
  const orderId = validId(req.params.id);
  const by = req.user!._id;
  const body = req.body ?? {};
  const input = selection(body);
  if (typeof body.key !== "string" || !/^[a-zA-Z0-9-]{16,80}$/.test(body.key)) throw new AppError("Thiếu mã chống gửi trùng.", 400);
  const allowedReasons: readonly string[] = input.kind === "exchange" ? exchangeReasons : refundReasons;
  if (!allowedReasons.includes(body.reason) || body.conditions !== true) throw new AppError("Chọn lý do và xác nhận điều kiện đổi/trả.", 400);
  const description = field(body.description ?? "", "Mô tả tối đa 1000 ký tự; lý do khác cần mô tả.", 1000, body.reason === "Khác");
  const photos: unknown = body.photos ?? [];
  if (!Array.isArray(photos) || photos.length > 3 || photos.some(url => typeof url !== "string" || !/^\/uploads\/[a-f0-9-]{36}\.(jpg|jpeg|png|webp)$/i.test(url))) throw new AppError("Ảnh minh chứng không hợp lệ.", 400);
  const fingerprint = createHash("sha256").update(JSON.stringify([input, body.reason, description, photos, body.amount])).digest("hex");
  return mongoose.connection.transaction(async session => {
    const lock = await Order.updateOne({ _id: orderId, user_id: by }, { $inc: { aftersale_revision: 1 } }, { session });
    if (!lock.matchedCount) throw new AppError("Không tìm thấy đơn hàng.", 404);
    const prior = await AfterSale.findOne({ order_id: orderId, request_key: body.key }).session(session);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw new AppError("Mã gửi đã dùng cho một yêu cầu khác.", 409);
      return prior;
    }
    const ctx = await context(orderId, by, session);
    const priced = quote(ctx,input);
    if (body.amount !== priced.amount) throw new AppError("Số tiền dự kiến đã thay đổi. Vui lòng kiểm tra lại.", 409);
    const created = new AfterSale({ order_id: orderId, user_id: by, kind: input.kind, request_key: body.key,
      fingerprint, reason: body.reason, description, photos, ...priced, instructions: ctx.instructions,
      history: [{ stage: "pending", note: body.reason, at: new Date(), by }] });
    return created.save({ session });
  });
});
const openStages = ["pending", "approved", "awaiting_goods", "inspected", "exchange_shipping", "awaiting_refund", "refund_failed"] as const;
const doneStages = ["exchanged", "refunded", "rejected"] as const;

export const listAfterSales = endpoint(async req => {
  const { skip, limit } = readPagination(req.query, 25);
  const stage = req.query.stage;
  const queue = req.query.queue;
  if (stage && !stages.some(s => s === stage)) throw new AppError("Trạng thái không hợp lệ.", 400);
  const matched = stages.find(s => s === stage);
  const filter = matched
    ? { stage: matched }
    : queue === "open"
      ? { stage: { $in: openStages } }
      : queue === "done"
        ? { stage: { $in: doneStages } }
        : {};
  const [rows, total, openCount, doneCount] = await Promise.all([
    AfterSale.find(filter).sort({ created_at: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    AfterSale.countDocuments(filter),
    AfterSale.countDocuments({ stage: { $in: openStages } }),
    AfterSale.countDocuments({ stage: { $in: doneStages } }),
  ]);
  return { rows, total, counts: { open: openCount, done: doneCount, all: openCount + doneCount } };
});
const common: Record<string,string[]> = {
  pending: ["approved","rejected"], approved: ["awaiting_goods","rejected"],
  awaiting_goods: ["inspected","rejected"], inspected: ["rejected"], exchange_shipping: ["exchanged"], awaiting_refund: ["refunded","refund_failed"], refund_failed: ["refunded"],
};
export const advanceAfterSale = endpoint(async req => {
  const id = validId(req.params.id);
  const body = req.body ?? {};
  const by = req.user!._id;
  const target = field(body.stage, "Chọn bước xử lý.", 30);
  const note = field(body.note ?? "", "Vui lòng ghi nội dung xử lý (tối đa 1000 ký tự).", 1000, ["rejected","inspected","exchanged","refund_failed"].includes(target));
  const reference = target === "refunded" ? field(body.reference,"Nhập mã chứng từ hoàn tiền.",200) : "";
  if (target === "refund_failed" && req.user?.role !== "admin") throw new AppError("Cần quản trị viên đối soát hoàn tiền.",403);
  if (target === "refunded" && (req.user?.role !== "admin" || body.confirmed !== true)) throw new AppError("Quản trị viên cần xác nhận giao dịch hoàn tiền đã thành công.",403);
  return mongoose.connection.transaction(async session => {
    const row = await AfterSale.findById(id).session(session);
    if (!row) throw new AppError("Không tìm thấy yêu cầu.",404);
    if (row.stage === "refunded" && target === "refunded" && row.reference === reference) return row;
    const allowed = [...(common[row.stage] ?? [])];
    if (row.stage === "inspected") allowed.push(row.kind === "exchange" ? "exchange_shipping" : "awaiting_refund");
    if (!allowed.includes(target)) throw new AppError("Trạng thái yêu cầu đã thay đổi hoặc thao tác chưa hợp lệ.",409);
    const order = await Order.findByIdAndUpdate(row.order_id, { $inc: { aftersale_revision: 1 } }, { session, returnDocument: "after" });
    if (!order || order.order_status !== "completed") throw new AppError("Không thể đối soát đơn gốc.",409);
    for (const line of row.lines) {
      const reserve = row.kind === "exchange" && target === "approved";
      const release = row.kind === "exchange" && target === "rejected" && row.stage !== "pending";
      if (reserve || release) {
        if (!line.replacement) throw new AppError("Thiếu mã biến thể thay thế.",409);
        const delta = (reserve ? -1 : 1) * line.quantity;
        const filter = reserve ? { _id: line.replacement, product_id: line.product, status: true,
          stock_quantity: { $gte: line.quantity }, $expr: { $eq: [{ $ifNull: ["$sale_price","$price"] },line.purchase_price] } } : { _id: line.replacement };
        const changed = await Variant.updateOne(filter, { $inc: { stock_quantity: delta, __v: 1 } }, { session });
        if (!changed.matchedCount) throw new AppError("Biến thể thay thế hết tồn, đổi giá hoặc đã ngừng bán.",409);
        await Movement.create([{ variant_id: line.replacement, order_id: order._id, actor_id: by, kind: "adjustment", stock_delta: delta, note: (reserve ? "Giữ hàng đổi " : "Trả tồn đã giữ ") + id }], { session });
      }
      if (target === "inspected") {
        const damaged = body.damaged?.[String(line.detail)];
        if (!Number.isSafeInteger(damaged) || damaged < 0 || damaged > line.quantity) throw new AppError("Ghi số lượng hàng lỗi cho từng dòng đã nhận.",400);
        line.damaged = damaged;
        const good = line.quantity - damaged;
        const changed = await Variant.updateOne({ _id: line.variant }, { $inc: { stock_quantity: good, quarantine_quantity: damaged, __v: 1 } }, { session });
        if (!changed.matchedCount) throw new AppError("Chưa liên kết được dòng hàng với kho.",409);
        await Movement.create([{ variant_id: line.variant, order_id: order._id, actor_id: by, kind: "return_inspection", stock_delta: good, quarantine_delta: damaged, note }],{session});
      }
    }
    if (target === "awaiting_goods") row.instructions = field(body.instructions ?? row.instructions ?? "", "Hướng dẫn gửi hàng tối đa 1000 ký tự.",1000,false);
    if (target === "inspected") row.inspected_at = new Date();
    if (target === "exchange_shipping") row.tracking = field(body.tracking,"Nhập mã vận đơn hàng đổi.",160);
    if (target === "exchanged" && body.confirmed !== true) throw new AppError("Cần xác nhận đã giao hàng đổi thành công.",400);
    if (target === "refunded") {
      const total = (order.refunded_amount ?? order.refund?.amount ?? 0) + row.amount;
      if (order.payment_status !== "success" || !Number.isSafeInteger(total) || total > order.final_amount) throw new AppError("Tiền hoàn vượt khoản đã thu hoặc đơn chưa đối soát.",409);
      await recordReference(reference,order._id,session);
      row.reference = reference;
      order.refunded_amount = total;
      if (total === order.final_amount) order.payment_status = "refunded";
      await order.save({session});
    }
    row.stage = target as typeof row.stage;
    row.history.push({ stage: target, note, at: new Date(), by });
    return row.save({session});
  });
});
