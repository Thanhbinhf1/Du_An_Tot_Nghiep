"use client";

import { formatOrderDate } from "@/lib/order-date";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AdminPaginatedRequest, AdminRequest } from "./ProductVariantsManager";
import { navigate } from "./adminNavigation";
import type { ApiPagination } from "@/lib/api";
import AdminPagination, { adminListPath } from "./AdminPagination";
import AdminIcon from "./AdminIcon";
import CatalogDialog from "./CatalogDialog";
import { paymentMethodText } from "@/lib/order-api";

type PaymentRecord = {
  _id: string;
  order_id?: {
    _id: string;
    receiver_name: string;
    receiver_phone: string;
    final_amount: number;
    order_status: string;
    payment_status?: string;
    refunded_amount?: number;
    refund?: { amount: number; reference: string };
    payment_method: string;
    created_at: string;
  } | null;
  payment_method: "PayOS" | "VNPay" | "SePay" | "MoMo" | "BankTransfer";
  transaction_id: string;
  status: "pending" | "success" | "failed";
  paid_at?: string | null;
  created_at: string;
};

type CashflowSummary = {
  net_settled_revenue: number;
  net_settled_count: number;
  holding_online_amount: number;
  holding_online_count: number;
  cod_pending_settlement_amount: number;
  cod_pending_settlement_count: number;
  cod_in_transit_amount: number;
  cod_in_transit_count: number;
  refunded_total: number;
  pending_refund_amount: number;
  pending_refund_count: number;
};

type CodOrderRecord = {
  _id: string;
  receiver_name: string;
  receiver_phone: string;
  final_amount: number;
  shipping_fee: number;
  tracking_number?: string;
  order_status: string;
  delivered_at?: string;
  completed_at?: string;
  created_at: string;
  cod_settlement?: {
    amount: number;
    reference: string;
    note?: string;
    settled_at: string;
  };
};

type CashflowResponse = {
  summary: CashflowSummary;
  cod_orders: CodOrderRecord[];
};

export default function AdminPayments({
  request,
  paginatedRequest,
  isAdmin,
}: {
  request: AdminRequest;
  paginatedRequest: AdminPaginatedRequest;
  isAdmin: boolean;
}) {
  const [activeTab, setActiveTab] = useState<"gateways" | "cod">("gateways");
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [cashflow, setCashflow] = useState<CashflowResponse | null>(null);
  const [codFilter, setCodFilter] = useState<"pending" | "settled" | "all">("pending");
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<ApiPagination>();
  const [statusFilter, setStatusFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [cashflowLoading, setCashflowLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Modal state for confirming COD settlement
  const [settlingOrder, setSettlingOrder] = useState<CodOrderRecord | null>(null);
  const [settleRef, setSettleRef] = useState("");
  const [settleNote, setSettleNote] = useState("");
  const [settleBusy, setSettleBusy] = useState(false);
  const [settleError, setSettleError] = useState("");

  const formatPrice = (val: number) => `${new Intl.NumberFormat("vi-VN").format(val)} đ`;

  const fetchPayments = useCallback(
    (signal: AbortSignal) =>
      paginatedRequest<PaymentRecord[]>(
        adminListPath("/admin/payments", {
          page,
          limit: 25,
          summary: 1,
          status: statusFilter,
          method: methodFilter,
        }),
        { signal },
      )
        .then(({ data, pagination }) => {
          if (signal?.aborted) return;
          setPayments(data);
          setPagination(pagination);
          setError("");
        })
        .catch((cause: unknown) => {
          if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Không thể tải danh sách giao dịch thanh toán.");
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        }),
    [paginatedRequest, page, statusFilter, methodFilter],
  );

  const fetchCashflow = useCallback(
    (signal: AbortSignal) =>
      request<CashflowResponse>(`/admin/payments/cashflow?cod_status=${codFilter}`, { signal })
        .then((data) => {
          if (signal?.aborted) return;
          setCashflow(data);
        })
        .catch((cause: unknown) => {
          if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Không thể tải sổ cái dòng tiền.");
        })
        .finally(() => {
          if (!signal?.aborted) setCashflowLoading(false);
        }),
    [request, codFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchPayments(controller.signal);
    void fetchCashflow(controller.signal);
    return () => controller.abort();
  }, [fetchPayments, fetchCashflow, revision]);

  async function handleConfirmCodSettle(event: FormEvent) {
    event.preventDefault();
    if (!settlingOrder || settleBusy) return;
    const ref = settleRef.trim();
    if (ref.length < 3) {
      setSettleError("Vui lòng nhập mã phiếu đối soát hoặc mã giao dịch ngân hàng (tối thiểu 3 ký tự).");
      return;
    }
    setSettleBusy(true);
    setSettleError("");
    try {
      await request(`/admin/payments/cod-settle/${settlingOrder._id}`, {
        method: "POST",
        body: JSON.stringify({ reference: ref, note: settleNote.trim() }),
      });
      setNotice(`Đã xác nhận đối soát tiền COD cho đơn #${settlingOrder._id.slice(-8).toUpperCase()} (mã chứng từ: ${ref}).`);
      setSettlingOrder(null);
      setSettleRef("");
      setSettleNote("");
      setCashflowLoading(true);
      setRevision((v) => v + 1);
    } catch (cause) {
      setSettleError(cause instanceof Error ? cause.message : "Không thể xác nhận đối soát COD.");
    } finally {
      setSettleBusy(false);
    }
  }

  const summary = cashflow?.summary;
  const codOrders = cashflow?.cod_orders ?? [];

  return (
    <div className="admin-payments-page">
      {/* CASHFLOW LEDGER OVERVIEW */}
      <div className="admin-panel" style={{ marginBottom: 18 }}>
        <div className="admin-toolbar">
          <div>
            <h2>Sổ cái Dòng tiền &amp; Đối soát</h2>
            <p className="admin-muted">
              Phân tách rõ tiền thực nhận đã chốt sổ, tiền online tạm giữ chờ hoàn tất đơn, tiền COD chờ hãng vận chuyển chuyển về và hoàn tiền.
            </p>
          </div>
          <button
            type="button"
            className="admin-button"
            onClick={() => {
              setLoading(true);
              setCashflowLoading(true);
              setNotice("");
              setRevision((value) => value + 1);
            }}
            disabled={loading || cashflowLoading}
          >
            {loading || cashflowLoading ? "Đang tải..." : "Làm mới số liệu"}
          </button>
        </div>

        {notice && <p className="admin-success">{notice}</p>}
        {error && <p className="admin-alert">{error}</p>}

        <div className="admin-metric-grid" aria-label="Tổng quan dòng tiền cửa hàng">
          <article className="admin-metric-card">
            <span className="admin-tile-icon tone-green"><AdminIcon name="payments" /></span>
            <div>
              <span>Doanh thu thực nhận (Đã về sổ)</span>
              <strong>{summary ? formatPrice(summary.net_settled_revenue) : "—"}</strong>
              <small style={{ display: "block", color: "#64748b", marginTop: 2 }}>
                {summary ? `${summary.net_settled_count} đơn đã hoàn tất & đối soát` : ""}
              </small>
            </div>
          </article>

          <article className="admin-metric-card">
            <span className="admin-tile-icon tone-blue"><AdminIcon name="work" /></span>
            <div>
              <span>Tiền Online tạm giữ (Chờ hoàn tất)</span>
              <strong>{summary ? formatPrice(summary.holding_online_amount) : "—"}</strong>
              <small style={{ display: "block", color: "#64748b", marginTop: 2 }}>
                {summary ? `${summary.holding_online_count} đơn đã trả trước, đang xử lý / giao` : ""}
              </small>
            </div>
          </article>

          <article className="admin-metric-card">
            <span className="admin-tile-icon tone-amber"><AdminIcon name="orders" /></span>
            <div>
              <span>COD chờ hãng vận chuyển đối soát</span>
              <strong>{summary ? formatPrice(summary.cod_pending_settlement_amount) : "—"}</strong>
              <small style={{ display: "block", color: "#64748b", marginTop: 2 }}>
                {summary
                  ? `${summary.cod_pending_settlement_count} đơn đã giao${summary.cod_in_transit_count > 0 ? ` · ${summary.cod_in_transit_count} đơn đang giao (${formatPrice(summary.cod_in_transit_amount)})` : ""}`
                  : ""}
              </small>
            </div>
          </article>

          <article className="admin-metric-card">
            <span className="admin-tile-icon tone-red"><AdminIcon name="refund" /></span>
            <div>
              <span>Đã hoàn tiền cho khách</span>
              <strong>{summary ? formatPrice(summary.refunded_total) : "—"}</strong>
              <small style={{ display: "block", color: summary && summary.pending_refund_count > 0 ? "#dc2626" : "#64748b", fontWeight: summary && summary.pending_refund_count > 0 ? 600 : 400, marginTop: 2 }}>
                {summary
                  ? summary.pending_refund_count > 0
                    ? `⚠ Cần hoàn ${summary.pending_refund_count} đơn (${formatPrice(summary.pending_refund_amount)})`
                    : "Không có đơn chờ hoàn tiền"
                  : ""}
              </small>
            </div>
          </article>
        </div>
      </div>

      {/* SUB-TABS: ONLINE GATEWAYS vs COD SETTLEMENT */}
      <div className="admin-order-tabs" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={`order-tab-btn ${activeTab === "gateways" ? "active" : ""}`}
          onClick={() => setActiveTab("gateways")}
        >
          💳 Giao dịch cổng thanh toán Online
        </button>
        <button
          type="button"
          className={`order-tab-btn ${activeTab === "cod" ? "active" : ""}`}
          onClick={() => setActiveTab("cod")}
        >
          🚚 Đối soát COD từ hãng vận chuyển
          {summary && summary.cod_pending_settlement_count > 0 && (
            <span style={{ marginLeft: 8, padding: "2px 7px", borderRadius: 999, background: "#f59e0b", color: "#111827", fontSize: 11, fontWeight: 700 }}>
              {summary.cod_pending_settlement_count} chờ chốt
            </span>
          )}
        </button>
      </div>

      {activeTab === "gateways" ? (
        <div className="admin-panel">
          <div className="admin-filter-bar">
            <div className="filter-select-group">
              <label htmlFor="admin-payment-method">Phương thức</label>
              <select
                id="admin-payment-method"
                value={methodFilter}
                onChange={(e) => { setLoading(true); setPage(1); setMethodFilter(e.target.value); }}
                className="admin-select"
              >
                <option value="all">Tất cả cổng</option>
                {(["BankTransfer", "SePay", "MoMo", "VNPay", "PayOS"] as const).map((method) => (
                  <option value={method} key={method}>{paymentMethodText[method]}</option>
                ))}
              </select>
            </div>

            <div className="filter-select-group">
              <label htmlFor="admin-payment-state">Trạng thái</label>
              <select
                id="admin-payment-state"
                value={statusFilter}
                onChange={(e) => { setLoading(true); setPage(1); setStatusFilter(e.target.value); }}
                className="admin-select"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="success">Đã thu tiền</option>
                <option value="pending">Chờ xác nhận</option>
                <option value="failed">Thất bại</option>
              </select>
            </div>
          </div>

          <div className="admin-table-wrap" role="region" aria-label="Bảng thanh toán" tabIndex={0}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Mã GD / Ngày</th>
                  <th>Mã đơn hàng</th>
                  <th>Khách hàng</th>
                  <th>Cổng thanh toán</th>
                  <th>Mã tham chiếu ngân hàng</th>
                  <th style={{ textAlign: "right" }}>Số tiền</th>
                  <th style={{ textAlign: "center" }}>Trạng thái</th>
                  <th>Thời gian thanh toán</th>
                </tr>
              </thead>
              <tbody>
                {loading || error || payments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="admin-empty">
                      {loading ? "Đang tải dữ liệu giao dịch..." : error ? "Chưa thể hiển thị danh sách giao dịch." : "Không có giao dịch nào phù hợp."}
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p._id}>
                      <td>
                        <code>{p._id.slice(-8).toUpperCase()}</code>
                        <br />
                        <small>{formatOrderDate(p.created_at)}</small>
                      </td>
                      <td>
                        {p.order_id ? (
                          <button className="workspace-link" onClick={() => navigate("orders", { search: p.order_id!._id })}>
                            #{p.order_id._id.slice(-8).toUpperCase()}
                          </button>
                        ) : (
                          <span className="admin-muted">Đơn đã xóa</span>
                        )}
                      </td>
                      <td>
                        {p.order_id ? (
                          <>
                            <strong>{p.order_id.receiver_name}</strong>
                            <br />
                            <small>{p.order_id.receiver_phone}</small>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <span className="payment-method-chip">{p.payment_method}</span>
                      </td>
                      <td>
                        {p.transaction_id ? <code>{p.transaction_id}</code> : <span className="admin-muted">Chưa có</span>}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <strong>{formatPrice(p.order_id?.final_amount ?? 0)}</strong>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <span
                          className={`payment-status-badge ${p.status === "success" ? "paid" : p.status === "pending" ? "unpaid" : "failed"}`}
                        >
                          {p.status === "success" ? "Thành công" : p.status === "pending" ? "Đang chờ" : "Thất bại"}
                        </span>
                        {(p.order_id?.refunded_amount || p.order_id?.payment_status === "refunded") && (
                          <p>
                            Đơn đã hoàn tiền: {formatPrice(p.order_id.refunded_amount ?? p.order_id.refund?.amount ?? 0)}
                            <br />
                            <small>Mã hoàn: {p.order_id.refund?.reference}</small>
                          </p>
                        )}
                      </td>
                      <td>
                        {p.paid_at ? <small>{formatOrderDate(p.paid_at)}</small> : <span className="admin-muted">—</span>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <AdminPagination page={page} pagination={pagination} loading={loading} onPage={(value) => { setPage(value); setLoading(true); }} />
        </div>
      ) : (
        <div className="admin-panel">
          <div className="admin-filter-bar" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <div className="filter-select-group">
              <label htmlFor="admin-cod-state">Trạng thái đối soát COD</label>
              <select
                id="admin-cod-state"
                value={codFilter}
                onChange={(e) => {
                  setCashflowLoading(true);
                  setCodFilter(e.target.value as "pending" | "settled" | "all");
                }}
                className="admin-select"
              >
                <option value="pending">Chờ hãng vận chuyển đối soát</option>
                <option value="settled">Đã nhận tiền đối soát</option>
                <option value="all">Tất cả đơn COD đã giao</option>
              </select>
            </div>
            <p className="admin-muted" style={{ margin: 0, fontSize: 12.5 }}>
              Khi đơn vị vận chuyển chuyển tiền thu hộ về ngân hàng shop, bấm <strong>Xác nhận đã nhận tiền</strong> để chốt vào Doanh thu thực nhận.
            </p>
          </div>

          <div className="admin-table-wrap" role="region" aria-label="Bảng đối soát COD" tabIndex={0}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách hàng</th>
                  <th>Ngày giao / hoàn thành</th>
                  <th>Mã vận đơn</th>
                  <th style={{ textAlign: "right" }}>Tiền thu hộ COD</th>
                  <th style={{ textAlign: "center" }}>Trạng thái đối soát</th>
                  <th style={{ textAlign: "right" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {cashflowLoading || codOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="admin-empty">
                      {cashflowLoading
                        ? "Đang tải danh sách đơn COD..."
                        : codFilter === "pending"
                          ? "Tuyệt vời! Không có đơn COD nào đang chờ đối soát."
                          : "Chưa có đơn COD nào phù hợp bộ lọc."}
                    </td>
                  </tr>
                ) : (
                  codOrders.map((o) => {
                    const settled = Boolean(o.cod_settlement?.settled_at);
                    return (
                      <tr key={o._id}>
                        <td>
                          <button className="workspace-link" onClick={() => navigate("orders", { search: o._id })}>
                            #{o._id.slice(-8).toUpperCase()}
                          </button>
                        </td>
                        <td>
                          <strong>{o.receiver_name}</strong>
                          <br />
                          <small>{o.receiver_phone}</small>
                        </td>
                        <td>
                          <small>{formatOrderDate(o.completed_at ?? o.delivered_at ?? o.created_at)}</small>
                        </td>
                        <td>
                          {o.tracking_number ? <code>{o.tracking_number}</code> : <span className="admin-muted">—</span>}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <strong>{formatPrice(o.final_amount)}</strong>
                        </td>
                        <td style={{ textAlign: "center" }}>
                          {settled ? (
                            <div>
                              <span className="payment-status-badge paid">Đã về tài khoản</span>
                              <div style={{ fontSize: 11.5, color: "#475569", marginTop: 3 }}>
                                Mã: <code>{o.cod_settlement?.reference}</code>
                                <br />
                                {o.cod_settlement?.settled_at && formatOrderDate(o.cod_settlement.settled_at)}
                              </div>
                            </div>
                          ) : (
                            <span className="payment-status-badge unpaid">Chờ ĐVVC đối soát</span>
                          )}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          {settled ? (
                            <span className="admin-muted" style={{ fontSize: 12 }}>Đã chốt sổ</span>
                          ) : isAdmin ? (
                            <button
                              type="button"
                              className="admin-button"
                              style={{ padding: "6px 12px", fontSize: 12.5 }}
                              onClick={() => {
                                setSettlingOrder(o);
                                setSettleRef("");
                                setSettleNote("");
                                setSettleError("");
                              }}
                            >
                              Xác nhận đã nhận tiền
                            </button>
                          ) : (
                            <span className="admin-muted" style={{ fontSize: 12 }}>Chỉ Quản trị viên</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {settlingOrder && (
        <CatalogDialog
          title={`Xác nhận đối soát COD #${settlingOrder._id.slice(-8).toUpperCase()}`}
          close={() => { if (!settleBusy) setSettlingOrder(null); }}
        >
          <form onSubmit={handleConfirmCodSettle} style={{ display: "grid", gap: 14 }}>
            <p style={{ margin: 0, fontSize: 13.5, color: "#334155" }}>
              Xác nhận đơn vị vận chuyển đã chuyển khoản <strong>{formatPrice(settlingOrder.final_amount)}</strong> về tài khoản cửa hàng cho đơn hàng của <strong>{settlingOrder.receiver_name}</strong>.
            </p>
            {settleError && <p className="admin-alert" style={{ margin: 0 }}>{settleError}</p>}
            <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
              Mã phiếu đối soát / Mã giao dịch ngân hàng *
              <input
                required
                minLength={3}
                maxLength={100}
                placeholder="VD: GHTK-DS-20261129 hoặc FT2633312345"
                value={settleRef}
                onChange={(e) => setSettleRef(e.target.value)}
                disabled={settleBusy}
                style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid #d1d5db", fontWeight: 400 }}
              />
            </label>
            <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
              Ghi chú (tùy chọn)
              <input
                maxLength={300}
                placeholder="VD: Đợt đối soát thứ 2 hàng tuần"
                value={settleNote}
                onChange={(e) => setSettleNote(e.target.value)}
                disabled={settleBusy}
                style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid #d1d5db", fontWeight: 400 }}
              />
            </label>
            <div className="catalog-actions">
              <button type="button" disabled={settleBusy} onClick={() => setSettlingOrder(null)}>Hủy</button>
              <button type="submit" className="primary" disabled={settleBusy}>
                {settleBusy ? "Đang chốt sổ..." : "Xác nhận đã nhận tiền"}
              </button>
            </div>
          </form>
        </CatalogDialog>
      )}
    </div>
  );
}
