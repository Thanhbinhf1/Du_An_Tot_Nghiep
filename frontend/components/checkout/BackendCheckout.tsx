"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import AddressLocations from "@/components/account/AddressLocations";
import { useDemoAuth } from "@/lib/demo-auth";
import { getBackendCart, notifyCartChanged, type BackendCart } from "@/lib/cart-api";
import {
  emptyShippingAddress,
  formatShippingAddress,
  getShippingAddresses,
  saveShippingAddress,
  type ShippingAddress,
  type ShippingAddressInput,
} from "@/lib/address-api";
import { createBackendOrder, getCheckoutQuote, paymentMethodText, type CheckoutQuote, type CreateOrderRequest, type PaymentMethod, type ShippingMethod } from "@/lib/order-api";
import { ApiError } from "@/lib/api";
import { createOnlineCheckout } from "@/lib/online-checkout";
import { useCatalogProducts } from "@/lib/useCatalogProducts";
import { formatVnd } from "@/data/products";
import PaymentMethodSelector from "./PaymentMethodSelector";

type CreatedOrder = {
  id: string;
  method: PaymentMethod;
};

export default function BackendCheckout() {
  const { token, role, isHydrated } = useDemoAuth();
  if (!isHydrated) return <div className="container" style={{ padding: 40 }}><p>Đang kiểm tra đăng nhập...</p></div>;
  if (role === "admin" || role === "staff") {
    return (
      <div className="container checkout-empty">
        <h1 className="page-title">Thanh toán</h1>
        <p>Tài khoản quản trị không được phép đặt mua sản phẩm. Vui lòng sử dụng tài khoản khách hàng để mua hàng.</p>
        <Link href="/admin" className="pill-button dark">
          Về trang quản trị
        </Link>
      </div>
    );
  }
  if (!token) {
    return (
      <div className="container checkout-empty">
        <h1 className="page-title">Thanh toán</h1>
        <p>Vui lòng đăng nhập để tiến hành đặt hàng.</p>
        <Link href="/dang-nhap" className="pill-button dark">
          Đăng nhập ngay
        </Link>
      </div>
    );
  }
  return <CheckoutContent key={token} token={token} />;
}

function CheckoutContent({ token }: { token: string }) {
  const router = useRouter();
  const { products } = useCatalogProducts();

  const [cart, setCart] = useState<BackendCart | null>(null);
  const [addresses, setAddresses] = useState<ShippingAddress[]>([]);
  const [addressId, setAddressId] = useState("");
  const [showNewAddressModal, setShowNewAddressModal] = useState(false);
  const [newAddress, setNewAddress] = useState<ShippingAddressInput>(emptyShippingAddress);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState("");

  const [deliveryMethod, setDeliveryMethod] = useState<ShippingMethod>("Standard");
  const [preferredPaymentMethod, setPaymentMethod] = useState<PaymentMethod>("COD");
  const [note, setNote] = useState("");

  const [couponCode, setCouponCode] = useState("");
  const [requestedCoupon, setRequestedCoupon] = useState("");
  const [quoteResult, setQuoteResult] = useState<{ key: string; addressId: string; data?: CheckoutQuote; error?: string }>();
  const [quoteRevision, setQuoteRevision] = useState(0);
  const [refreshingCart, setRefreshingCart] = useState(false);
  const quoteKey = JSON.stringify([addressId, deliveryMethod, requestedCoupon, quoteRevision]);
  const quote = !refreshingCart && quoteResult?.key === quoteKey ? quoteResult.data : undefined;
  const expressAvailable = quoteResult?.addressId === addressId && quoteResult.data?.express_available;
  const availableMethods = quote?.payment_methods ?? [];
  const paymentMethod = availableMethods.includes(preferredPaymentMethod) ? preferredPaymentMethod : "COD";
  const quoteError = quoteResult?.key === quoteKey ? quoteResult.error : undefined;

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdOrder, setCreatedOrder] = useState<CreatedOrder | null>(null);
  const [retryRequest, setRetryRequest] = useState<CreateOrderRequest | null>(null);
  const [completedCOD, setCompletedCOD] = useState(false);

  const busy = useRef(false);

  useEffect(() => {
    let active = true;

    Promise.all([getBackendCart(token), getShippingAddresses(token)])
      .then(([cartData, addressData]) => {
        if (!active) return;

        setCart(cartData);
        setAddresses(addressData);
        const defaultAddr = addressData.find((item) => item.is_default) ?? addressData[0];
        if (defaultAddr) setAddressId(defaultAddr._id);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Không thể tải dữ liệu Checkout.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (loading || refreshingCart || !cart?.items.length || !addressId || createdOrder) return;
    const controller = new AbortController();
    getCheckoutQuote({ address_id: addressId, shipping_method: deliveryMethod, coupon_code: requestedCoupon }, token, controller.signal)
      .then((data) => {
        if (!Array.isArray(data.cart_lines) || !/^[a-f0-9]{64}$/.test(data.cart_snapshot ?? "")) {
          throw new Error("Không thể đối chiếu giỏ hàng với báo giá. Vui lòng kiểm tra lại.");
        }
        const lines = new Map(data.cart_lines.map((line) => [line.id, line]));
        const matches = lines.size === cart.items.length && cart.items.every((item) => {
          const line = lines.get(item._id);
          const variant = item.product_variant_id;
          return line && variant && line.variant_id === variant._id &&
            line.sku === variant.sku && line.size === variant.size && line.color === variant.color &&
            line.quantity === item.quantity && line.unit_price === item.price;
        });
        if (!matches) throw new Error("Giỏ hàng đã thay đổi. Hãy cập nhật giỏ hàng và kiểm tra lại các sản phẩm.");
        if (!controller.signal.aborted) {
          const confirmedAddress = data.address;
          if (confirmedAddress) setAddresses((current) => current.map((address) => address._id === confirmedAddress._id ? { ...address, ...confirmedAddress } : address));
          setQuoteResult({ key: quoteKey, addressId, data });
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setQuoteResult({ key: quoteKey, addressId, error: cause instanceof Error ? cause.message : "Không thể kiểm tra tổng tiền." });
        }
      });
    return () => controller.abort();
  }, [addressId, cart, createdOrder, deliveryMethod, loading, quoteKey, refreshingCart, requestedCoupon, token]);

  function selectAddress(id: string) {
    setAddressId(id);
    setDeliveryMethod("Standard");
  }

  function handleApplyCoupon() {
    setRequestedCoupon(couponCode.trim().toUpperCase());
    setQuoteRevision((value) => value + 1);
  }

  async function refreshCheckoutCart() {
    setRefreshingCart(true);
    try {
      const [cartData, addressData] = await Promise.all([getBackendCart(token), getShippingAddresses(token)]);
      setCart(cartData);
      setAddresses(addressData);
      if (!addressData.some((address) => address._id === addressId)) {
        selectAddress((addressData.find((address) => address.is_default) ?? addressData[0])?._id ?? "");
      }
      setQuoteRevision((value) => value + 1);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải lại được giỏ hàng.");
    } finally {
      setRefreshingCart(false);
    }
  }

  async function handleSaveNewAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingAddress(true);
    setAddressError("");
    try {
      const saved = await saveShippingAddress(token, newAddress);
      setAddresses((prev) => [saved, ...prev]);
      selectAddress(saved._id);
      setShowNewAddressModal(false);
      setNewAddress(emptyShippingAddress);
    } catch (cause) {
      setAddressError(cause instanceof Error ? cause.message : "Không thể lưu địa chỉ.");
    } finally {
      setSavingAddress(false);
    }
  }

  const cartSubtotal = quote?.total_product_amount ?? cart?.total_price ?? 0;
  const shippingFee = quote?.shipping_fee;
  const comboDiscountAmount = quote?.combo_discount_amount ?? 0;
  const couponDiscountAmount = quote?.coupon_discount_amount ?? Math.max(0, (quote?.discount_amount ?? 0) - comboDiscountAmount);
  const appliedCombos = quote?.applied_combos ?? [];
  const finalTotal = quote?.final_amount;

  async function continuePayment(order: CreatedOrder) {
    if (!token) throw new Error("Phiên đăng nhập không hợp lệ.");

    if (order.method === "COD") {
      setCompletedCOD(true);
      return;
    }

    if (order.method === "BankTransfer") {
      router.push(`/payment/bank-transfer?orderId=${encodeURIComponent(order.id)}`);
      return;
    }

    const paymentUrl = await createOnlineCheckout(order.id, order.method, token);
    window.location.assign(paymentUrl);
  }

  async function handleSubmit() {
    const canPlaceOrder = quote && cart?.items.length && addressId && availableMethods.includes(paymentMethod);
    if (busy.current || (!createdOrder && !retryRequest && !canPlaceOrder)) {
      return;
    }

    busy.current = true;
    setSubmitting(true);
    setError("");

    try {
      let order = createdOrder;

      if (!order) {
        const request = retryRequest ?? (quote ? {
            address_id: addressId,
            payment_method: paymentMethod,
            note: note.trim(),
            shipping_method: deliveryMethod,
            coupon_code: requestedCoupon,
            expected_total: quote.final_amount,
            expected_cart_snapshot: quote.cart_snapshot,
        } : null);
        if (!request) return;
        setRetryRequest(request);
        const response = await createBackendOrder(request, token);
        setRetryRequest(null);
        notifyCartChanged();
        if (response.order_status !== "pending" || response.payment_status !== "pending") {
          router.push(`/orders/${encodeURIComponent(response.order_id)}`);
          return;
        }

        order = {
          id: response.order_id,
          method: response.payment_method,
        };

        setCreatedOrder(order);
      }

      await continuePayment(order);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
        setRetryRequest(null);
        if (!createdOrder) setQuoteRevision((value) => value + 1);
      }
      setError(cause instanceof Error ? cause.message : "Không thể hoàn tất đơn hàng.");
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="container" style={{ padding: 40 }}>
        <p role="status">Đang tải thông tin thanh toán...</p>
      </div>
    );
  }

  return (
    <section className="container checkout-page" style={{ paddingBottom: 64 }}>
      <nav className="breadcrumb store-purchase-path" aria-label="Vị trí trong cửa hàng">
        <Link href="/cart">Giỏ hàng</Link> <span aria-hidden="true">/</span> <span aria-current="page">Thanh toán</span>
      </nav>
      <h1 className="page-title">Xác nhận đơn hàng & Thanh toán</h1>

      {error && (
        <div className="cart-error-banner" role="alert">
          <p>{error}</p>
        </div>
      )}

      {createdOrder ? (
        <div className="panel" style={{ maxWidth: 640, margin: "24px auto", padding: 32, textAlign: "center" }}>
          <div style={{ fontSize: 44, color: "#267844", marginBottom: 12 }}>✓</div>
          <h2>{completedCOD ? "Đặt hàng thành công!" : "Đơn hàng đã được tạo thành công"}</h2>

          <p style={{ margin: "14px 0", fontSize: 16 }}>
            Mã đơn hàng: <strong>#{createdOrder.id.slice(-8).toUpperCase()}</strong>
          </p>

          <p className="small muted">Mã định danh hệ thống: {createdOrder.id}</p>

          <p style={{ marginTop: 12 }}>
            Phương thức thanh toán: <strong>{paymentMethodText[createdOrder.method] ?? createdOrder.method}</strong>
          </p>

          <p style={{ margin: "16px 0", color: "#555" }}>
            {completedCOD
              ? "Cảm ơn bạn đã mua sắm tại VSC_BAPD! Đơn hàng COD của bạn đang chờ xác nhận."
              : "Vui lòng hoàn tất thanh toán để đơn hàng được xử lý ngay lập tức."}
          </p>

          {!completedCOD && (
            <button
              type="button"
              className="pill-button dark"
              disabled={submitting}
              onClick={handleSubmit}
              style={{ marginTop: 12 }}
            >
              {submitting ? "Đang xử lý..." : "Tiếp tục thanh toán"}
            </button>
          )}

          <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 24, flexWrap: "wrap" }}>
            <Link className="pill-button" href={`/orders/${encodeURIComponent(createdOrder.id)}`}>
              Xem chi tiết đơn hàng
            </Link>
            <Link className="pill-button" href="/products">
              Tiếp tục mua sắm
            </Link>
          </div>
        </div>
      ) : !cart?.items.length ? (
        <div className="panel" style={{ maxWidth: 560, margin: "24px auto", padding: 32, textAlign: "center" }}>
          <h2>Giỏ hàng của bạn đang trống</h2>
          <p className="muted" style={{ margin: "10px 0 20px" }}>
            Hãy chọn thêm sản phẩm vào giỏ hàng trước khi tiến hành thanh toán.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/products" className="pill-button dark">Khám phá sản phẩm</Link>
            <Link href="/cart" className="pill-button">Xem giỏ hàng</Link>
          </div>
        </div>
      ) : (
        <div className="two-column">
          {/* CỘT TRÁI: ĐỊA CHỈ, VẬN CHUYỂN, PHƯƠNG THỨC THANH TOÁN */}
          <div className="checkout-main-flow">
            {/* 1. ĐỊA CHỈ NHẬN HÀNG */}
            <section className="checkout-section">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <h2 className="section-title" style={{ margin: 0 }}>
                  1. Địa chỉ nhận hàng
                </h2>
                <button
                  type="button"
                  className="pill-button small-pill"
                  onClick={() => setShowNewAddressModal(true)}
                >
                  + Thêm địa chỉ mới
                </button>
              </div>

              {!addresses.length ? (
                <div className="panel">
                  <p>Bạn chưa lưu địa chỉ giao hàng nào.</p>
                  <button
                    type="button"
                    className="pill-button dark small-pill"
                    onClick={() => setShowNewAddressModal(true)}
                  >
                    Nhập địa chỉ giao hàng
                  </button>
                </div>
              ) : (
                <div className="address-picker-grid" style={{ display: "grid", gap: 10 }}>
                  {addresses.map((addr) => {
                    const isSelected = addr._id === addressId;
                    return (
                      <label
                        key={addr._id}
                        className={`panel address-card${isSelected ? " selected" : ""}`}
                        style={{
                          display: "flex",
                          gap: 12,
                          alignItems: "flex-start",
                          cursor: "pointer",
                          padding: 14,
                          border: isSelected ? "2px solid #111" : "1px solid #ddd",
                          background: isSelected ? "#fffdfa" : "#fff",
                        }}
                      >
                        <input
                          type="radio"
                          name="shipping_address_id"
                          value={addr._id}
                          checked={isSelected}
                          onChange={() => selectAddress(addr._id)}
                          style={{ marginTop: 4, accentColor: "#111" }}
                        />
                        <div style={{ flex: 1, fontSize: 13 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong>{addr.receiver_name}</strong>
                            <span>({addr.receiver_phone})</span>
                            {addr.is_default && (
                              <span
                                style={{
                                  fontSize: 10,
                                  background: "#111",
                                  color: "#fff",
                                  padding: "2px 6px",
                                  borderRadius: 2,
                                }}
                              >
                                Mặc định
                              </span>
                            )}
                          </div>
                          <p style={{ margin: "4px 0 0", color: "#555" }}>
                            {formatShippingAddress(addr)}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 2. PHƯƠNG THỨC VẬN CHUYỂN */}
            <section className="checkout-section" style={{ marginTop: 24 }}>
              <h2 className="section-title">2. Phương thức vận chuyển</h2>
              <div style={{ display: "grid", gap: 10 }}>
                <label
                  className="panel"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    cursor: "pointer",
                    padding: 14,
                    border: deliveryMethod === "Standard" ? "2px solid #111" : "1px solid #ddd",
                  }}
                >
                  <input
                    type="radio"
                    name="delivery_method"
                    value="Standard"
                    checked={deliveryMethod === "Standard"}
                    onChange={() => setDeliveryMethod("Standard")}
                    style={{ accentColor: "#111" }}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <strong>Giao hàng Tiêu chuẩn</strong>
                      <strong>{quote ? (quote.standard_shipping_fee === 0 ? "Miễn phí" : formatVnd(quote.standard_shipping_fee)) : "—"}</strong>
                    </div>
                    <span className="small muted">
                      {quote ? `Miễn phí giao tiêu chuẩn từ ${formatVnd(quote.free_shipping_threshold)}` : "Phí giao hàng được cập nhật theo giỏ hàng."}
                    </span>
                  </div>
                </label>

                {expressAvailable && <label
                  className="panel"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    cursor: "pointer",
                    padding: 14,
                    border: deliveryMethod === "Express" ? "2px solid #111" : "1px solid #ddd",
                  }}
                >
                  <input
                    type="radio"
                    name="delivery_method"
                    value="Express"
                    checked={deliveryMethod === "Express"}
                    onChange={() => setDeliveryMethod("Express")}
                    style={{ accentColor: "#111" }}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <strong>Giao hàng Hỏa tốc</strong>
                      <strong>{quote ? formatVnd(quote.express_shipping_fee) : "—"}</strong>
                    </div>
                  </div>
                </label>}
                {addressId && quote && !quote.express_available && (
                  <p className="small muted">Địa chỉ này hiện hỗ trợ giao tiêu chuẩn.</p>
                )}
              </div>
            </section>

            {/* 3. PHƯƠNG THỨC THANH TOÁN */}
            <PaymentMethodSelector
              value={paymentMethod}
              onChange={setPaymentMethod}
              available={availableMethods}
              configured={quote?.configured_payment_methods ?? []}
            />

            {/* 4. GHI CHÚ ĐƠN HÀNG */}
            <section className="checkout-section">
              <h2 className="section-title">4. Ghi chú giao hàng</h2>
              <textarea
                className="form-field"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Ghi chú về thời gian giao hàng, chỉ dẫn đường đi..."
                style={{ width: "100%", padding: 12 }}
              />
            </section>
          </div>

          {/* CỘT PHẢI: XEM LẠI SẢN PHẨM & TỔNG KẾT CHI PHÍ */}
          <aside className="summary-column">
            {/* DANH SÁCH SẢN PHẨM ĐẶT HÀNG */}
            <div className="panel" style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                <strong>Sản phẩm ({cart?.total_quantity ?? 0})</strong>
                <Link href="/cart" className="small" style={{ textDecoration: "underline" }}>
                  Sửa giỏ hàng
                </Link>
              </div>

              <div style={{ display: "grid", gap: 12, maxHeight: 320, overflowY: "auto", paddingRight: 4 }}>
                {cart?.items.map((item) => {
                  const variant = item.product_variant_id;
                  const productId =
                    typeof variant?.product_id === "string"
                      ? variant.product_id
                      : variant?.product_id
                        ? String(variant.product_id)
                        : "";
                  const product = products.find((p) => p.id === productId);
                  const title = product?.name ?? variant?.sku ?? "Sản phẩm";

                  return (
                    <div
                      key={item._id}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "54px minmax(0, 1fr) auto",
                        gap: 10,
                        alignItems: "center",
                        fontSize: 12,
                        paddingBottom: 8,
                        borderBottom: "1px solid #eee",
                      }}
                    >
                      {product?.image ? (
                        <img
                          src={product.image}
                          alt={title}
                          style={{ width: 54, height: 68, objectFit: "cover" }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 54,
                            height: 68,
                            background: "#eee",
                            display: "grid",
                            placeItems: "center",
                            fontSize: 10,
                          }}
                        >
                          VSC_BAPD
                        </div>
                      )}

                      <div>
                        <strong style={{ display: "block", fontSize: 12, lineHeight: 1.3 }}>{title}</strong>
                        <span className="small muted">
                          Màu: {variant?.color} • Size: {variant?.size}
                        </span>
                        <div className="small">Số lượng: x{item.quantity}</div>
                      </div>

                      <div style={{ textAlign: "right" }}>
                        <strong>{formatVnd(item.subtotal)}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* MÃ GIẢM GIÁ */}
            <div className="panel" style={{ marginBottom: 16 }}>
              <strong style={{ display: "block", marginBottom: 8, fontSize: 13 }}>Mã giảm giá VSC_BAPD</strong>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="Nhập mã giảm giá"
                  aria-label="Mã giảm giá"
                  maxLength={100}
                  style={{ flex: 1, padding: "8px 10px", fontSize: 12, border: "1px solid #ccc" }}
                />
                <button
                  type="button"
                  className="pill-button small-pill"
                  onClick={handleApplyCoupon}
                >
                  Áp dụng
                </button>
              </div>
              {requestedCoupon && (
                <div style={{ marginTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: "#267844" }}>{quote ? "✓ " : ""}{requestedCoupon}</span>
                  <button
                    type="button"
                    className="text-button small"
                    onClick={() => {
                      setRequestedCoupon("");
                      setCouponCode("");
                    }}
                  >
                    Gỡ
                  </button>
                </div>
              )}
              {quoteError && (
                <p role="alert" style={{ margin: "6px 0 0", color: "#b42318", fontSize: 12 }}>
                  {quoteError}{" "}
                  <button type="button" className="text-button" disabled={refreshingCart || submitting} onClick={() => void refreshCheckoutCart()}>
                    {refreshingCart ? "Đang cập nhật…" : "Cập nhật giỏ hàng"}
                  </button>
                </p>
              )}
            </div>

            {/* BẢNG TỔNG KẾT ĐƠN HÀNG */}
            <div className="panel">
              <div className="summary-row">
                <span>Tạm tính hàng hóa</span>
                <span>{formatVnd(cartSubtotal)}</span>
              </div>
              <div className="summary-row">
                <span>Phí giao hàng</span>
                <span>{shippingFee == null ? "—" : shippingFee === 0 ? "Miễn phí" : formatVnd(shippingFee)}</span>
              </div>
              {comboDiscountAmount > 0 && (
                <div className="summary-row" style={{ color: "#0f6b4b", fontWeight: 600 }}>
                  <span>
                    Ưu đãi Combo bộ phối
                    {appliedCombos.length > 0 && (
                      <small style={{ display: "block", fontWeight: 400, color: "#4b5563" }}>
                        {appliedCombos.map((c) => `${c.title}${c.sets_count > 1 ? ` ×${c.sets_count}` : ""}`).join(", ")}
                      </small>
                    )}
                  </span>
                  <span>−{formatVnd(comboDiscountAmount)}</span>
                </div>
              )}
              {couponDiscountAmount > 0 && (
                <div className="summary-row" style={{ color: "#e60012" }}>
                  <span>Mã giảm giá</span>
                  <span>−{formatVnd(couponDiscountAmount)}</span>
                </div>
              )}
              <div className="summary-row total" style={{ fontSize: 17, fontWeight: 700 }}>
                <span>Tổng đơn đặt hàng</span>
                <span style={{ color: "#e60012" }}>{finalTotal == null ? "—" : formatVnd(finalTotal)}</span>
              </div>
            </div>

            {/* NÚT XÁC NHẬN ĐẶT HÀNG */}
            <button
              type="button"
              className="pill-button dark place-order-button"
              disabled={
                submitting ||
                (!retryRequest && (!quote || !cart?.items.length || !addressId || !availableMethods.includes(paymentMethod)))
              }
              onClick={handleSubmit}
              style={{
                width: "100%",
                marginTop: 18,
                padding: "14px 20px",
                fontSize: 15,
                fontWeight: 700,
              }}
            >
              {submitting
                ? "Đang xử lý đơn hàng..."
                : retryRequest ? "Kiểm tra lại yêu cầu đặt hàng" : paymentMethod === "COD"
                  ? "Đặt hàng ngay (COD)"
                  : `Thanh toán qua ${paymentMethodText[paymentMethod] ?? paymentMethod}`}
            </button>

            <p className="small muted" style={{ marginTop: 12, textAlign: "center", lineHeight: 1.5 }}>
              Bằng việc bấm Đặt hàng, bạn đồng ý với các điều khoản mua sắm và chính sách giao nhận của VSC_BAPD.
            </p>
          </aside>
        </div>
      )}

      {/* MODAL THÊM ĐỊA CHỈ MỚI TRỰC TIẾP TẠI CHECKOUT */}
      {showNewAddressModal && (
        <div
          className="image-zoom-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Thêm địa chỉ nhận hàng mới"
          onClick={() => setShowNewAddressModal(false)}
        >
          <div
            className="image-zoom-dialog"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 520, width: "100%" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Thêm địa chỉ giao hàng</h2>
              <button
                type="button"
                className="text-button"
                onClick={() => setShowNewAddressModal(false)}
              >
                Đóng ×
              </button>
            </div>

            {addressError && <p style={{ color: "#b42318", fontSize: 12 }}>{addressError}</p>}

            <form onSubmit={handleSaveNewAddress} style={{ display: "grid", gap: 10, marginTop: 10 }}>
              <label className="form-field" style={{ margin: 0 }}>
                Họ và tên người nhận
                <input
                  required
                  value={newAddress.receiver_name}
                  onChange={(e) => setNewAddress({ ...newAddress, receiver_name: e.target.value })}
                  placeholder="Ví dụ: Nguyễn Văn A"
                />
              </label>

              <label className="form-field" style={{ margin: 0 }}>
                Số điện thoại
                <input
                  required
                  type="tel"
                  value={newAddress.receiver_phone}
                  onChange={(e) => setNewAddress({ ...newAddress, receiver_phone: e.target.value })}
                  placeholder="Ví dụ: 0912345678"
                />
              </label>

              <AddressLocations province={newAddress.province_code} ward={newAddress.ward_code} disabled={savingAddress}
                onChange={(province_code, ward_code) => setNewAddress({ ...newAddress, province_code, ward_code })} />

              <label className="form-field" style={{ margin: 0 }}>
                Địa chỉ chi tiết (Số nhà, tên đường)
                <input
                  required
                  value={newAddress.address_detail}
                  onChange={(e) => setNewAddress({ ...newAddress, address_detail: e.target.value })}
                  placeholder="Ví dụ: Số 12 ngõ 34 đường Cầu Giấy"
                />
              </label>

              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 12 }}>
                <button
                  type="button"
                  className="pill-button"
                  onClick={() => setShowNewAddressModal(false)}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="pill-button dark"
                  disabled={savingAddress || !newAddress.province_code || !newAddress.ward_code}
                >
                  {savingAddress ? "Đang lưu..." : "Lưu & Chọn địa chỉ này"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
