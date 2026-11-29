import { AppError } from "../middlewares/AppError.js";

const day = 86_400_000;
const vnOffset = 7 * 3600_000;

function midnight(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AppError("Ngày phải có dạng YYYY-MM-DD.", 400);
  const utc = Date.parse(value + "T00:00:00Z");
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 10) !== value) throw new AppError("Ngày không tồn tại.", 400);
  return utc - vnOffset;
}

export function vnGatewayDate(value: string) {
  if (!/^\d{14}$/.test(value)) throw new Error("Invalid gateway date");
  const hour = Number(value.slice(8,10)), minute = Number(value.slice(10,12)), second = Number(value.slice(12));
  if (hour > 23 || minute > 59 || second > 59) throw new Error("Invalid gateway time");
  return new Date(midnight(value.slice(0,4) + "-" + value.slice(4,6) + "-" + value.slice(6,8)) + ((hour * 60 + minute) * 60 + second) * 1000);
}

export function orderDateFilter(query: Record<string, unknown>, now = new Date()) {
  const field = query.date_field ?? "created_at";
  if (typeof field !== "string" || !["created_at", "paid_at", "delivered_at", "completed_at"].includes(field)) throw new AppError("Mốc thời gian không hợp lệ.", 400);
  let start, end;
  if (query.period !== undefined) {
    if (!["1","7","30"].includes(String(query.period)) || query.from !== undefined || query.to !== undefined) throw new AppError("Khoảng thời gian không hợp lệ.", 400);
    end = (Math.floor((+now + vnOffset) / day) + 1) * day - vnOffset;
    start = end - Number(query.period) * day;
  } else {
    if (query.from !== undefined) start = midnight(query.from);
    if (query.to !== undefined) end = midnight(query.to) + day;
    if (start !== undefined && end !== undefined && start >= end) throw new AppError("Ngày kết thúc trước ngày bắt đầu.", 400);
  }
  if (start === undefined && end === undefined) return {};
  return { [field]: { ...(start !== undefined && { $gte: new Date(start) }), ...(end !== undefined && { $lt: new Date(end) }) } };
}
