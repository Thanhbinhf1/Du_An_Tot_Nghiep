import History from "../models/orderStatusHistoryModel.js";
import type { Types, QueryFilter } from "mongoose";
import type { IOrder } from "../models/orderModel.js";
import { AppError } from "../middlewares/AppError.js";

// These filters drive both dashboard counts and the order lists they open.
export const orderQueues = {
  ready: {
    order_status: "pending",
    $or: [{ payment_status: "success" }, { payment_method: "COD", payment_status: "pending" }],
  },
  awaiting_payment: {
    order_status: "pending", payment_method: { $ne: "COD" }, payment_status: "pending",
  },
  packing: { order_status: { $in: ["processing", "preparing"] }, $or: [{ payment_status: "success" }, { payment_method: "COD", payment_status: "pending" }] },
  delivery_issue: { order_status: "delivery_failed" },
  incoming_return: { order_status: "returning" },
  refund_due: { order_status: { $in: ["cancelled", "returned"] }, payment_status: "success" },
} satisfies Record<string, QueryFilter<IOrder>>;

export function orderQueueFilter(queue: unknown): QueryFilter<IOrder> {
  if (queue === undefined || queue === "" || queue === "all") return {};
  if (typeof queue !== "string" || !Object.hasOwn(orderQueues, queue)) {
    throw new AppError("Nhóm công việc không hợp lệ.", 400);
  }
  return orderQueues[queue as keyof typeof orderQueues];
}

// Both endpoints use the same persisted settlement state before skip/limit.
export const queuePriority = {
  $switch: {
    branches: [
      { case: { $and: [{ $in: ["$payment_method", ["VNPay", "MoMo"]] }, { $eq: ["$payment_status", "success"] }] }, then: -1 },
      { case: { $and: [{ $ne: ["$payment_method", "COD"] }, { $eq: ["$payment_status", "success"] }] }, then: 0 },
      { case: { $and: [{ $eq: ["$payment_method", "COD"] }, { $in: ["$payment_status", ["pending", "success"]] }] }, then: 1 },
    ],
    default: 2,
  },
};

export async function attachConfirmationTimes(orders: { _id: Types.ObjectId; order_status: string; confirmed_at?: Date | undefined }[]) {
  const missing = orders.filter(o => !o.confirmed_at && o.order_status !== "pending");
  if (!missing.length) return;
  const events = await History.aggregate<{ _id: Types.ObjectId; at: Date }>([
    { $match: { order_id: { $in: missing.map(o => o._id) }, status: "processing" } },
    { $group: { _id: "$order_id", at: { $min: "$created_at" } } },
  ]);
  const times = new Map(events.map(e => [String(e._id),e.at]));
  for (const o of missing) o.confirmed_at = times.get(String(o._id));
}
