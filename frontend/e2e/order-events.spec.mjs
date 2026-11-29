import { test, expect, api, db, oid, signIn, token, order } from "./helpers.mjs";

test("ORDER-EVENTS · COD, thu sau giao, lịch sử và ngày Việt Nam", async ({ page }) => {
  const staff = await signIn(page, "admin");
  const { order_id: id } = await order();
  const path = "/admin/orders/" + id;
  const update = (status, extra = {}) => api(path + "/status", { method: "PATCH", token: staff, data: { status, ...extra } });
  for (const status of ["processing", "preparing", "shipping", "delivered"]) expect((await update(status)).status).toBe(200);
  expect((await update("completed")).status).toBe(409);
  expect((await update("shipping")).status).toBe(409);
  const delivered = await db.collection("orders").findOne({ _id: oid(id) });
  expect(delivered.payment_status).toBe("pending");
  await page.goto("/admin#orders?search=" + id);
  page.on("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Xác nhận đã thu đủ COD", exact: true }).click();
  await page.locator("tr").filter({ hasText: id.slice(-8).toUpperCase() }).getByRole("button", { name: "Hoàn thành", exact: true }).click();
  await expect.poll(async () => (await db.collection("orders").findOne({ _id: oid(id) })).order_status).toBe("completed");
  expect((await update("completed")).status).toBe(200);
  const row = await db.collection("orders").findOne({ _id: oid(id) });
  expect(row.delivered_at).toEqual(delivered.delivered_at);
  expect(row.paid_at).toBeInstanceOf(Date);
  expect(await db.collection("orderstatushistories").countDocuments({ order_id: oid(id), status: "completed" })).toBe(1);
  const buyer = await token();
  expect((await api("/orders/" + id + "/cancel", { method: "PATCH", token: buyer, data: { reason: "QA cancel completed order" } })).status).toBe(409);
  const list = async query => (await api("/admin/orders?search=" + id + "&" + query, { token: staff })).body.pagination;
  expect((await list("queue=packing")).total).toBe(0);
  const stats = () => api("/admin/dashboard", { token: staff });
  const daily = (await stats()).body.data.dailyEvents;
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0,10);
  const bucket = daily.find(d => d._id === today);
  expect(bucket.placed).toBeGreaterThan(0);
  expect(bucket.completed).toBeGreaterThan(0);
  expect(bucket.collected).toBeGreaterThanOrEqual(row.final_amount);
  await db.collection("orders").updateOne({ _id: oid(id) }, { $set: {
    created_at: new Date("2026-01-31T16:59:00Z"), delivered_at: new Date("2026-01-31T17:00:00Z"),
    paid_at: new Date("2026-02-01T17:00:00Z"), completed_at: new Date("2026-02-02T17:00:00Z") } });
  for (const [field, date] of [["created_at","2026-01-31"],["delivered_at","2026-02-01"],["paid_at","2026-02-02"],["completed_at","2026-02-03"]]) {
    const result = await list("date_field=" + field + "&from=" + date + "&to=" + date);
    expect(result.total).toBe(1);
    expect(result.statusCounts.completed).toBe(1);
  }
  expect((await list("from=2026-02-01&to=2026-02-01")).total).toBe(0);
  await db.collection("orders").updateOne({ _id: oid(id) }, { $unset: { delivered_at: "", completed_at: "" } });
  await signIn(page, "customer");
  await page.goto("/orders/" + id);
  await expect(page.getByText("Ngày giao · Chưa ghi nhận")).toBeVisible();
  await expect(page.getByRole("button", { name: /Hủy đơn/ })).toHaveCount(0);
});
