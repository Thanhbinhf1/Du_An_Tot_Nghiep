import mongoose from "mongoose";
import Order from "../models/orderModel.js";
import Payment from "../models/paymentModel.js";

import History from "../models/orderStatusHistoryModel.js";

type SettlementResult = "confirmed" | "already_confirmed" | "conflict";

export async function confirmVNPaySuccess(input: {
  eventAt?: Date;
  txnRef: string;
  transactionNo: string;
  amount: string;
}): Promise<SettlementResult> {
  if (
    !/^[a-zA-Z0-9]{1,100}$/.test(input.txnRef) ||
    !/^\d{1,15}$/.test(input.transactionNo) ||
    !/^\d+$/.test(input.amount)
  ) {
    return "conflict";
  }

  return mongoose.connection.transaction(async (session) => {
    const payment = await Payment.findOne({
      payment_method: "VNPay",
      transaction_id: input.txnRef,
    }).session(session);

    if (!payment) {
      return "conflict";
    }

    const order = await Order.findById(payment.order_id).session(session);

    if (!order || order.payment_method !== "VNPay") {
      return "conflict";
    }

    if (
      !Number.isSafeInteger(order.final_amount) ||
      !Number.isSafeInteger(order.final_amount * 100) ||
      input.amount !== String(order.final_amount * 100)
    ) {
      return "conflict";
    }

    // Giao dịch đã được ghi nhận thành công trước đó
    if (
      payment.status === "success" &&
      ["success", "refunded"].includes(order.payment_status) &&
      order.transaction_id === input.transactionNo
    ) {
      return "already_confirmed";
    }

    const waiting = order.order_status === "pending" && order.payment_status === "pending" && payment.status === "pending";
    const late = order.order_status === "cancelled" && order.payment_status === payment.status && ["pending", "failed"].includes(payment.status);
    if (!waiting && !late) return "conflict";
    const receivedAt = new Date();

    const updatedOrder = await Order.findOneAndUpdate(
      {
        _id: order._id,
        payment_method: "VNPay",
        payment_status: order.payment_status,
        order_status: order.order_status,
      },
      {
        $set: {
          payment_status: "success",
          transaction_id: input.transactionNo,
          paid_at: receivedAt,
        },
      },
      {
        session,
        returnDocument: "after",
        runValidators: true,
      },
    );

    if (!updatedOrder) {
      throw new Error("Order state conflict");
    }

    const updatedPayment = await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        payment_method: "VNPay",
        status: payment.status,
      },
      {
        $set: {
          status: "success",
          ...(input.eventAt && { provider_event_at: input.eventAt }),
          paid_at: receivedAt,
        },
      },
      {
        session,
        returnDocument: "after",
        runValidators: true,
      },
    );

    if (!updatedPayment) {
      // Lỗi làm transaction rollback cả Order
      throw new Error("Payment state conflict");
    }

    await History.create([{ order_id: order._id, status: order.order_status,
      note: late ? "VNPay xác nhận thu tiền sau hủy · chờ hoàn tiền." : "VNPay xác nhận đã thu tiền." }], { session });
    return "confirmed";
  });
}
