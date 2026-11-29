import { randomUUID } from "node:crypto";
import { test, expect, api, state, db, oid, signIn, token, order, unique } from "./helpers.mjs";

test("VSC lifecycle · tìm có dấu, đổi nhanh từ khóa, Back và mở sản phẩm", async ({ page, isMobile }) => {
  const suffix = unique("QA");
  const name = "Áo thun Đỏ " + suffix;
  const original = await db.collection("products").findOne({ _id: oid(state.products[1].id) });
  const product = { ...original, _id: oid(), name, slug: suffix };
  await db.collection("products").insertMany([product, { ...product, _id: oid(), status:false, name:"Ẩn " + suffix, slug:"hidden-"+suffix }]);
  await db.collection("productvariants").insertOne({ product_id: product._id, size:"M", color:"Đỏ", sku:suffix, price:123000, status:true, stock_quantity:1 });
  await page.goto("/products");
  if (isMobile) await page.getByRole("button", { name:"Mở tìm kiếm" }).click();
  const input = page.locator("#header-search-query");
  await input.fill("ao thun");
  await input.fill("ao  thun do " + suffix);
  const link = page.locator(".search-suggestion-list a").filter({ hasText:name });
  await expect(link).toContainText("123.000");
  await input.press("Enter");
  await expect(page.locator("#catalog-query")).toHaveValue("ao thun do " + suffix);
  await expect(page.locator(".product-grid")).toContainText(name);
  await page.reload();
  await expect(input).toHaveValue("ao thun do " + suffix);
  if (isMobile) await page.getByRole("button", { name:"Mở tìm kiếm" }).click();
  await input.focus();
  await link.click();
  await expect(page).toHaveURL(new RegExp("/product/" + product._id));
  await page.goBack();
  await expect(page.locator("#catalog-query")).toHaveValue("ao thun do " + suffix);
  if (isMobile && !await input.isVisible()) await page.getByRole("button", { name:"Mở tìm kiếm" }).click();
  await input.fill("an " + suffix);
  await expect(page.locator(".search-overlay-status")).toContainText("Chưa tìm thấy");
  await input.fill("");
  await expect(page.locator("#header-search-results")).toContainText("Danh mục phổ biến");
});

test("VSC lifecycle · hàng chờ nhiều trang và hai người xác nhận", async ({ page }) => {
  const admin = await signIn(page,"admin");
  const id = (await order("COD",2)).order_id;
  const saved = await db.collection("orders").findOne({ _id:oid(id) });
  expect(saved.order_status).toBe("pending");
  const marker = unique("queue");
  const cases = [["VNPay","pending"],["COD","pending"],["BankTransfer","success"],["MoMo","success"]];
  const batch = cases.map(([payment_method,payment_status],i) => ({ ...saved, _id:oid(), receiver_name:marker,
    checkout_snapshot: randomUUID(), payment_method,payment_status,created_at:new Date(1700000000000+i) }));
  await db.collection("orders").insertMany(batch);
  const path = "/admin/orders?status=pending&limit=2&search=" + marker + "&page=";
  const rows = [];
  for (const n of [1,2]) rows.push(...(await api(path+n,{token:admin})).body.data);
  expect(rows.map(r => r.payment_method)).toEqual(["MoMo","BankTransfer","COD","VNPay"]);
  const confirm = (id,access) => api("/admin/orders/"+id+"/status",{token:access,method:"PATCH",data:{status:"processing"}});
  expect((await confirm(batch[0]._id,admin)).status).toBe(409);
  await page.goto("/admin#orders?search="+id);
  await expect(page.getByRole("button",{name:"Xác nhận đơn",exact:true})).toBeVisible();
  const other = await page.context().browser().newContext();
  try {
    const secondPage = await other.newPage();
    await signIn(secondPage,"admin");
    await secondPage.goto(state.web+"/admin#orders?search="+id);
    const tabs = [page,secondPage];
    await Promise.all(tabs.map(tab => expect(tab.getByRole("button",{name:"Xác nhận đơn",exact:true})).toBeVisible()));
    // Release both real API calls together after each browser has clicked its button.
    let arrived = 0;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    for (const tab of tabs) await tab.route("**/admin/orders/"+id+"/status",async route => {
      if (route.request().method() === "PATCH") {
        arrived += 1;
        if (arrived === 2) release();
        await gate;
      }
      await route.continue();
    });
    const responses = tabs.map(tab => tab.waitForResponse(r => r.url().endsWith("/orders/"+id+"/status") && r.request().method() === "PATCH"));
    await Promise.all(tabs.map(tab => tab.getByRole("button",{name:"Xác nhận đơn",exact:true}).click()));
    expect((await Promise.all(responses)).map(r=>r.status()).sort()).toEqual([200,409]);
  } finally { await other.close(); }
  await expect(page.locator("tr").filter({hasText:id.slice(-8).toUpperCase()}).locator(".status-pill")).toHaveText("Đã xác nhận",{timeout:12000});
  expect(await db.collection("orderstatushistories").countDocuments({order_id:oid(id),status:"processing"})).toBe(1);
  expect((await db.collection("orders").findOne({_id:oid(id)})).confirmed_at).toBeInstanceOf(Date);
});

test("VSC lifecycle · đổi một phần, hoàn có giảm giá và chống gửi trùng", async ({ page }) => {
  const customer = await signIn(page);
  const admin = await token("admin");
  const id = (await order("COD",2)).order_id;
  const detail = await db.collection("orderdetails").findOne({order_id:oid(id)});
  const second = {...detail, _id:oid(), product_name:state.products[3].name, sku:"QA-3-M-DEN", product_id:oid(state.products[3].id), product_variant_id:oid(state.products[3].variants[0].id), price_at_buy:103000, quantity:1};
  await db.collection("orderdetails").insertOne(second);
  await db.collection("orderdetails").updateOne({_id:detail._id},{$set:{quantity:2}});
  await db.collection("orders").updateOne({_id:oid(id)},{$set:{order_status:"completed",payment_status:"success",completed_at:new Date(),
    total_product_amount:307000,discount_amount:30700,shipping_fee:0,final_amount:276300}});
  const path = "/orders/"+id+"/after-sales";
  expect((await api(path,{token:await token("other")})).status).toBe(404);
  await page.goto("/orders/"+id);
  await page.getByRole("button",{name:"Yêu cầu đổi / trả hàng",exact:true}).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox",{name:new RegExp(detail.product_name)}).check();
  await dialog.getByRole("button",{name:"Tiếp tục"}).click();
  await dialog.getByRole("button",{name:"Quay lại"}).click();
  await expect(dialog.getByRole("checkbox",{name:new RegExp(detail.product_name)})).toBeChecked();
  await dialog.getByRole("button",{name:"Tiếp tục"}).click();
  await dialog.getByRole("button",{name:/Trả hàng & hoàn tiền/}).click();
  await dialog.getByRole("button",{name:"Tiếp tục"}).click();
  await dialog.getByRole("combobox").selectOption("Sản phẩm bị lỗi đường may, rách hoặc hỏng khóa");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button",{name:"Tiếp tục"}).click();
  await expect(dialog).toContainText("91.800");
  // Store the real request, then simulate a lost acknowledgement on the way back.
  await page.route("**/orders/"+id+"/after-sales", async route => {
    if (route.request().method() === "POST") { await route.fetch(); await route.abort("failed"); }
    else await route.continue();
  }, { times:1 });
  await dialog.getByRole("button",{name:"Xác nhận gửi yêu cầu",exact:true}).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button",{name:"Xác nhận gửi yêu cầu",exact:true}).click();
  await expect(dialog).toContainText("Bước 5 / 5");
  const refund = (await api(path,{token:customer})).body.data.requests[0];
  const line = String(detail._id);
  const move = (row,stage,extra={}) => api("/admin/after-sales/"+row._id,{method:"PATCH",token:admin,data:{stage,note:"QA kiểm hàng",...extra}});
  for (const s of ["approved","awaiting_goods","inspected","awaiting_refund"]) expect((await move(refund,s,{damaged:{[line]:0}})).status).toBe(200);
  expect((await move(refund,"refunded",{confirmed:false,reference:"QA"})).status).toBe(403);
  expect((await move(refund,"refund_failed")).body.data.stage).toBe("refund_failed");
  const ref = unique("refund");
  expect((await move(refund,"refunded",{confirmed:true,reference:ref})).status).toBe(200);
  expect((await move(refund,"refunded",{confirmed:true,reference:ref})).status).toBe(200);
  const partial = await db.collection("orders").findOne({_id:oid(id)});
  expect(partial.refunded_amount).toBe(91800); expect(partial.payment_status).toBe("success");
  const variants = state.products[2].variants;
  const payload = {kind:"exchange",reason:"Muốn đổi sang màu sắc khác phù hợp hơn",conditions:true,key:randomUUID(),amount:0,lines:[{detail:line,quantity:1,replacement:variants[2].id}]};
  const submit = () => api(path,{method:"POST",token:customer,data:payload});
  expect((await submit()).status).toBe(409);
  payload.lines[0].replacement = variants[1].id;
  const both = await Promise.all([submit(),submit()]);
  expect(both.map(r=>r.status)).toEqual([200,200]);
  expect(both[0].body.data._id).toBe(both[1].body.data._id);
  const exchange = both[0].body.data;
  for (const s of ["approved","awaiting_goods","inspected","exchange_shipping","exchanged"]) {
    expect((await move(exchange,s,{damaged:{[line]:1},tracking:"QA-EX",confirmed:true})).status).toBe(200);
  }
  const final = (await api(path,{token:customer})).body.data;
  expect(final.requests).toHaveLength(2);
  const legacyId = oid();
  const original = await db.collection("orders").findOne({_id:oid(id)});
  const legacy = { ...original, _id:legacyId, checkout_snapshot:randomUUID() };
  delete legacy.completed_at;
  delete legacy.confirmed_at;
  await db.collection("orders").insertOne(legacy);
  await page.goto("/orders/"+legacyId);
  await expect(page.getByRole("heading",{name:"Tiến trình đơn hàng"})).toBeVisible();
  expect((await api("/orders/"+legacyId+"/after-sales",{token:customer})).body.data.eligible).toBe(false);
  expect((await api(path,{token:await token("other"),method:"POST",data:payload})).status).toBe(404);
  const adminPage = await page.context().newPage();
  await signIn(adminPage,"admin");
  await adminPage.goto("/admin#returns");
  await adminPage.getByRole("button",{name:new RegExp(exchange._id.slice(-8),"i")}).click();
  await expect(adminPage.getByRole("link",{name:/Mở đơn gốc/})).toHaveAttribute("href","#orders?search="+id);
  await adminPage.close();
  expect(final.lines.find(l=>l.detail===line).available).toBe(0);
  expect(final.lines.find(l=>l.detail!==line).available).toBe(1);
});

test("VSC lifecycle · chuyển khoản đã đối soát lên đầu danh sách đang mở", async ({ page }) => {
  const access = await signIn(page,"admin");
  const marker = unique("waiting");
  const cod = (await order("COD",4)).order_id;
  const bank = (await order("BankTransfer",5)).order_id;
  await db.collection("orders").updateMany({ _id:{ $in:[oid(cod),oid(bank)] } },{ $set:{receiver_name:marker} });
  const payment = await api("/payments/bank-transfer",{method:"POST",token:await token(),data:{order_id:bank}});
  expect(payment.status).toBe(200);
  await page.goto("/admin#orders?search="+marker);
  await page.getByRole("button",{name:/^Chờ xác nhận/}).click();
  const first = page.locator(".admin-table tbody tr").first();
  await expect(first).toContainText(cod.slice(-8).toUpperCase());
  const paid = await api("/payments/"+payment.body.data.payment_id+"/confirm",{token:access, method:"PATCH",
    data:{transaction_id:unique("test-transfer"),amount:payment.body.data.amount}});
  expect(paid.status).toBe(200);
  await expect(first).toContainText(bank.slice(-8).toUpperCase(),{timeout:12000});
  await expect(first).toContainText("Ưu tiên · Đã thanh toán");
});
