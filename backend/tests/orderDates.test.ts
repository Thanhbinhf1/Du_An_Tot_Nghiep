import assert from "node:assert/strict";
import { test } from "node:test";
import { orderDateFilter, vnGatewayDate } from "../src/services/orderDates.js";
import { returnWindow } from "../src/services/afterSale.js";

test("Ngày Việt Nam qua tháng và năm; loại ngày không tồn tại", () => {
  assert.deepEqual(orderDateFilter({ date_field: "delivered_at", from: "2026-01-31", to: "2026-01-31" }), {
    delivered_at: { $gte: new Date("2026-01-30T17:00Z"), $lt: new Date("2026-01-31T17:00Z") }
  });
  assert.equal(vnGatewayDate("20260101000000").toISOString(), "2025-12-31T17:00:00.000Z");
  assert.throws(() => vnGatewayDate("20260229010101"));
  assert.throws(() => orderDateFilter({ from: "2026-12-31", to: "2026-12-30" }));
});
test("Hậu mãi nhận trước và đúng hạn, từ chối sau hạn và mốc bị thiếu", () => {
  const delivered = new Date("2026-01-31T16:59Z");
  const end = +delivered + 30 * 86400000;
  assert.deepEqual([-1, 0, 1].map(d => returnWindow(delivered, end + d).withinWindow), [true, true, false]);
  assert.equal(returnWindow(null).deadline, null);
  assert.equal(returnWindow(new Date("invalid")).withinWindow, false);
});
