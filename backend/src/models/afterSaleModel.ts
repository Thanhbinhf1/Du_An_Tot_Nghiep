import mongoose, { Schema, type Types } from "mongoose";

export const stages = ["pending", "approved", "awaiting_goods", "inspected", "exchange_shipping", "exchanged", "awaiting_refund", "refund_failed", "refunded", "rejected"] as const;
export interface ReturnLine {
  detail: Types.ObjectId; variant: Types.ObjectId; product: Types.ObjectId; replacement?: Types.ObjectId;
  replacement_sku?: string; replacement_label?: string; name: string; sku: string; size: string; color: string; image: string;
  purchase_price: number; quantity: number; amount: number; extra_units: number; damaged?: number;
}
export interface AfterSaleData {
  order_id: Types.ObjectId; user_id: Types.ObjectId; request_key: string; fingerprint: string;
  kind: "exchange" | "refund"; stage: typeof stages[number]; lines: ReturnLine[]; amount: number;
  reason: string; description?: string; photos: string[]; instructions?: string; tracking?: string;
  reference?: string; inspected_at?: Date; created_at: Date; updated_at: Date;
  history: { stage: string; note?: string; at: Date; by: Types.ObjectId }[];
}
const id = Schema.Types.ObjectId;
const line = new Schema<ReturnLine>({
  detail: { type: id, required: true }, variant: id, product: id,
  replacement: id, replacement_sku: String, replacement_label: String, name: { type: String, required: true },
  sku: String, size: String, color: String, image: String,
  purchase_price: Number, quantity: { type: Number, required: true }, amount: { type: Number, required: true },
  extra_units: { type: Number, required: true }, damaged: Number,
}, { _id: false });
const afterSale = new Schema<AfterSaleData>({
  order_id: { type: id, required: true, index: true }, user_id: { type: id, required: true },
  request_key: { type: String, required: true }, fingerprint: { type: String, required: true },
  kind: { type: String, enum: ["exchange", "refund"], required: true },
  stage: { type: String, enum: stages, default: "pending", required: true },
  lines: { type: [line], required: true }, amount: { type: Number, required: true },
  reason: { type: String, required: true }, description: String, photos: [String],
  instructions: String, tracking: String, reference: String, inspected_at: Date,
  history: [{ _id: false, stage: { type: String, required: true }, note: String, at: { type: Date, required: true }, by: { type: id, required: true } }],
}, { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } });
afterSale.index({ order_id: 1, request_key: 1 }, { unique: true });
afterSale.index({ stage: 1, created_at: -1, _id: -1 });
export default mongoose.model<AfterSaleData>("AfterSale", afterSale);

export const RefundReference = mongoose.model("RefundReference", new Schema({
  _id: { type: String, required: true }, order_id: { type: id, required: true },
}));
