export const stageLabels = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt yêu cầu",
  awaiting_goods: "Chờ lấy / nhận hàng trả",
  inspected: "Đã lấy & kiểm tra hàng trả",
  exchange_shipping: "Đang giao hàng đổi",
  exchanged: "Hoàn tất đổi hàng",
  awaiting_refund: "Chờ hoàn tiền",
  refund_failed: "Hoàn tiền lỗi · chờ xử lý lại",
  refunded: "Đã hoàn tiền",
  rejected: "Từ chối",
};
export type Stage = keyof typeof stageLabels;
export type ReturnLine = { detail: string; name: string; size: string; color: string; image: string; sku: string };
export type ReturnRecord = {
  _id: string; order_id: string; kind: "exchange" | "refund"; stage: Stage; reason: string; description?: string;
  amount: number; photos: string[]; instructions?: string; tracking?: string; reference?: string;
  lines: (ReturnLine & { quantity: number; replacement_sku?: string; replacement_label?: string; damaged?: number })[];
  history: { stage: Stage; at: string; by: string; note?: string }[];
};
export type ReturnOptions = { reason?: string | null; deadline?: string | null; eligible: boolean; canRefund: boolean; instructions: string; reasons: string[]; exchangeReasons?: string[]; refundReasons?: string[]; requests: ReturnRecord[];
  lines: (ReturnLine & { bought: number; available: number; options: { id: string; size: string; color: string; stock: number }[] })[] };
export { formatOrderDate as returnDate } from "./order-date";
