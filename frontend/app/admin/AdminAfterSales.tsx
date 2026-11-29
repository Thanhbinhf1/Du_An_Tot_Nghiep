"use client";

import { useEffect, useState, useRef, type FormEvent } from "react";
import { resolveProductImage } from "@/lib/api";
import { formatVnd } from "@/data/products";
import { stageLabels, type ReturnRecord, type Stage } from "@/lib/after-sale";
import ReturnTracking from "@/components/orders/ReturnTracking";
import AdminFeedback from "./AdminFeedback";
import type { AdminRequest } from "./ProductVariantsManager";

const stageTone: Record<Stage, "neutral" | "info" | "warn" | "success" | "danger"> = {
  pending: "warn",
  approved: "info",
  awaiting_goods: "info",
  inspected: "info",
  exchange_shipping: "info",
  exchanged: "success",
  awaiting_refund: "warn",
  refunded: "success",
  refund_failed: "danger",
  rejected: "danger",
};

function actions(row: ReturnRecord, admin: boolean): Stage[] {
  switch (row.stage) {
    case "pending": return ["approved", "rejected"];
    case "approved": return ["awaiting_goods", "rejected"];
    case "awaiting_goods": return ["inspected", "rejected"];
    case "inspected": return [row.kind === "exchange" ? "exchange_shipping" : "awaiting_refund", "rejected"];
    case "exchange_shipping": return ["exchanged"];
    case "awaiting_refund": return admin ? ["refunded", "refund_failed"] : [];
    case "refund_failed": return admin ? ["refunded"] : [];
    default: return [];
  }
}

const stageGuidance: Partial<Record<Stage, string>> = {
  approved: "Xác nhận yêu cầu hợp lệ theo chính sách đổi trả (còn hạn, đúng sản phẩm đã mua). Sau khi duyệt, hệ thống chuyển sang bước hướng dẫn lấy/nhận hàng trả.",
  awaiting_goods: "Gửi hướng dẫn đóng gói và địa chỉ nhận hàng hoàn (hoặc lịch shipper đến lấy hàng trả) cho khách hàng.",
  inspected: "Kho kiểm đếm hàng thực nhận. Hàng nguyên vẹn sẽ được tự động nhập lại tồn kho bán; hàng lỗi/hỏng nhập số lượng cách ly để đối soát.",
  exchange_shipping: "Kho đóng gói biến thể thay thế và bàn giao đơn vị vận chuyển, nhập mã vận đơn đổi để khách theo dõi.",
  exchanged: "Chỉ chốt hoàn tất sau khi đơn vị vận chuyển xác nhận khách đã nhận đúng hàng đổi.",
  awaiting_refund: "Chuyển hồ sơ sang bộ phận Kế toán / Quản trị viên để thực hiện chi hoàn tiền cho khách.",
  refunded: "Nghiệp vụ đối soát: Kế toán thực hiện chuyển khoản hoàn tiền qua ngân hàng / cổng thanh toán trước, sau đó nhập mã giao dịch (UNC / Transaction ID) và xác nhận để chốt đơn, tránh hoàn trùng.",
  refund_failed: "Ghi nhận lý do chuyển hoàn thất bại (sai số tài khoản, ngân hàng trả về…) để liên hệ khách cập nhật và xử lý lại.",
  rejected: "Nêu rõ lý do từ chối theo chính sách để khách hàng nắm thông tin minh bạch.",
};

const exchangeCarriers = [
  { code: "VSC", label: "VSC Express (Vận chuyển nội bộ)" },
  { code: "GHN", label: "Giao Hàng Nhanh (GHN)" },
  { code: "GHTK", label: "Giao Hàng Tiết Kiệm (GHTK)" },
  { code: "VTP", label: "Viettel Post (VTP)" },
] as const;

function makeExchangeTracking(rowId: string, carrierCode = "VSC") {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `${carrierCode}-EX-${ymd}-${rowId.slice(-6).toUpperCase()}`;
}

function ReturnAction({ row, admin, request, onSaved }: { row: ReturnRecord; admin: boolean; request: AdminRequest; onSaved: () => void }) {
  const choices = actions(row, admin);
  const [stage, setStage] = useState<Stage | undefined>(choices[0]);
  const [refundChannel, setRefundChannel] = useState("Chuyển khoản ngân hàng (UNC)");
  const [reference, setReference] = useState("");
  const [carrierCode, setCarrierCode] = useState<string>("VSC");
  const [tracking, setTracking] = useState(() => row.tracking || makeExchangeTracking(row._id, "VSC"));
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function generateInternalRef() {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    setReference(`REF-${ymd}-${row._id.slice(-6).toUpperCase()}`);
  }

  function handleCarrierChange(nextCode: string) {
    setCarrierCode(nextCode);
    setTracking((current) =>
      !current || /^(VSC|GHN|GHTK|VTP)-EX-/.test(current)
        ? makeExchangeTracking(row._id, nextCode)
        : current,
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = new FormData(event.currentTarget);
    const rawNote = String(form.get("note") || "").trim();
    const carrierLabel = exchangeCarriers.find((c) => c.code === carrierCode)?.label ?? carrierCode;
    const note = stage === "refunded"
      ? `[${refundChannel}]${rawNote ? ` ${rawNote}` : ` Đã hoàn ${formatVnd(row.amount)} cho khách hàng.`}`
      : stage === "exchange_shipping"
        ? `[${carrierLabel}]${rawNote ? ` ${rawNote}` : ` Đã bàn giao hàng đổi cho đơn vị vận chuyển.`}`
        : rawNote;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await request("/admin/after-sales/" + row._id, {
        method: "PATCH",
        body: JSON.stringify({
          stage,
          note,
          tracking: stage === "exchange_shipping" ? tracking.trim() : form.get("tracking"),
          instructions: form.get("instructions") ?? undefined,
          confirmed: form.has("confirmed"),
          reference: stage === "refunded" ? reference.trim() : form.get("reference"),
          damaged: Object.fromEntries(row.lines.map((l) => [l.detail, Number(form.get(l.detail))])),
        }),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật yêu cầu.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!choices.length) return null;

  return (
    <div className="aftersales-action-box">
      <div className="aftersales-section-head">
        <h4>Cập nhật bước xử lý</h4>
        <p>Chọn trạng thái tiếp theo và ghi chú đầy đủ để lưu lịch sử đối soát.</p>
      </div>
      <form className="admin-form" onSubmit={save}>
        <label className="wide">
          Bước xử lý tiếp theo
          <select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
            {choices.map((s) => <option key={s} value={s}>{stageLabels[s]}</option>)}
          </select>
        </label>

        {stage && stageGuidance[stage] && (
          <div className="wide aftersales-sop-box" role="note">
            <strong>Hướng dẫn nghiệp vụ</strong>
            <p>{stageGuidance[stage]}</p>
          </div>
        )}

        {stage === "awaiting_goods" && (
          <label className="wide">
            Hướng dẫn gửi hàng hoàn
            <textarea name="instructions" maxLength={1000} defaultValue={row.instructions} placeholder="Địa chỉ nhận hàng hoàn, đơn vị vận chuyển hoặc lưu ý đóng gói…" />
          </label>
        )}
        {stage === "inspected" && row.lines.map((l) => (
          <label key={l.detail} className="wide">
            {l.name} · {l.size}/{l.color} · Đã nhận {l.quantity}, số hàng lỗi đưa vào cách ly *
            <input type="number" name={l.detail} min={0} max={l.quantity} step={1} required defaultValue={0} />
          </label>
        ))}
        {stage === "exchange_shipping" && (
          <>
            <div className="wide aftersales-refund-summary">
              <div>
                <span>Đơn gốc &amp; Mã yêu cầu</span>
                <strong>Đơn #{row.order_id.slice(-8).toUpperCase()} · #{row._id.slice(-8).toUpperCase()}</strong>
              </div>
              <div>
                <span>Biến thể giao đổi cho khách</span>
                <strong>
                  {row.lines.map((l) => `${l.name} → ${l.replacement_label || `${l.size}/${l.color}`} (×${l.quantity})`).join("; ")}
                </strong>
              </div>
            </div>
            <label className="wide">
              Đơn vị vận chuyển
              <select value={carrierCode} onChange={(e) => handleCarrierChange(e.target.value)}>
                {exchangeCarriers.map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </label>
            <div className="wide aftersales-ref-field">
              <label>
                Mã vận đơn giao hàng đổi * (tự sinh theo đơn, có thể sửa nếu có mã hãng)
                <div className="aftersales-ref-row">
                  <input
                    required
                    name="tracking"
                    maxLength={160}
                    value={tracking}
                    onChange={(e) => setTracking(e.target.value)}
                    placeholder="VD: VSC-EX-20261128-6740D0"
                  />
                  <button
                    type="button"
                    className="admin-inline-button"
                    onClick={() => setTracking(makeExchangeTracking(row._id, carrierCode))}
                  >
                    Tạo mã tự động
                  </button>
                </div>
              </label>
            </div>
          </>
        )}
        {stage === "refunded" && (
          <>
            <div className="wide aftersales-refund-summary">
              <div>
                <span>Số tiền cần hoàn cho khách</span>
                <strong>{formatVnd(row.amount)}</strong>
              </div>
              <div>
                <span>Mã yêu cầu / Đơn gốc</span>
                <strong>#{row._id.slice(-8).toUpperCase()} · Đơn #{row.order_id.slice(-8).toUpperCase()}</strong>
              </div>
            </div>
            <label className="wide">
              Kênh hoàn tiền thực tế
              <select value={refundChannel} onChange={(e) => setRefundChannel(e.target.value)}>
                <option value="Chuyển khoản ngân hàng (UNC)">Chuyển khoản ngân hàng (UNC)</option>
                <option value="Hoàn qua cổng thanh toán gốc">Hoàn qua cổng thanh toán gốc (VNPay / MoMo / SePay)</option>
                <option value="Hoàn tiền mặt tại cửa hàng">Hoàn tiền mặt tại cửa hàng (Phiếu chi)</option>
              </select>
            </label>
            <div className="wide aftersales-ref-field">
              <label>
                Mã chứng từ / Mã giao dịch hoàn tiền *
                <div className="aftersales-ref-row">
                  <input
                    required
                    name="reference"
                    maxLength={200}
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="VD: FT261128948201 hoặc mã phiếu chi"
                  />
                  <button type="button" className="admin-inline-button" onClick={generateInternalRef}>
                    Tạo mã phiếu chi
                  </button>
                </div>
              </label>
            </div>
          </>
        )}
        {(stage === "exchanged" || stage === "refunded") && (
          <label className="wide">
            <input type="checkbox" name="confirmed" required />
            <span>{stage === "refunded" ? "Tôi xác nhận kế toán đã chuyển hoàn đủ số tiền và có chứng từ đối soát" : "Đã xác nhận khách nhận hàng đổi"}</span>
          </label>
        )}
        <label className="wide">
          {stage === "refund_failed"
            ? "Lỗi hoàn tiền và kết quả đối soát *"
            : stage === "rejected"
              ? "Lý do từ chối *"
              : "Ghi chú xử lý" + (stage === "inspected" || stage === "exchanged" ? " *" : "")}
          <textarea
            name="note"
            required={["rejected", "inspected", "exchanged", "refund_failed"].includes(stage ?? "")}
            maxLength={1000}
            placeholder={stage === "refunded" ? "VD: Đã chuyển khoản hoàn tiền qua Vietcombank, đối soát khớp chứng từ." : "Nhập ghi chú xử lý nội bộ hoặc phản hồi cho khách hàng…"}
          />
        </label>
        {error && <div className="wide"><AdminFeedback kind="error" message={error} /></div>}
        <div className="admin-actions wide">
          <button className="admin-button" disabled={busy}>
            {busy ? "Đang lưu…" : "Lưu bước xử lý"}
          </button>
        </div>
      </form>
    </div>
  );
}

const closedStages = new Set<Stage>(["exchanged", "refunded", "rejected"]);
const urgentStages = new Set<Stage>(["pending", "awaiting_refund", "refund_failed"]);
const stagePriority: Record<Stage, number> = {
  refund_failed: 0,
  pending: 1,
  awaiting_refund: 2,
  inspected: 3,
  awaiting_goods: 4,
  approved: 5,
  exchange_shipping: 6,
  exchanged: 7,
  refunded: 8,
  rejected: 9,
};

type QueueMode = "open" | "done" | "all";
type AfterSalesResponse = {
  rows: ReturnRecord[];
  total: number;
  counts?: { open: number; done: number; all: number };
};

export default function AdminAfterSales({ request, admin }: { request: AdminRequest; admin: boolean }) {
  const [queue, setQueue] = useState<QueueMode>("open");
  const [stage, setStage] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState("");
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<AfterSalesResponse>();
  const [error, setError] = useState("");

  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ page: String(page), limit: "25" });
    if (stage) params.set("stage", stage);
    else if (queue !== "all") params.set("queue", queue);

    request<AfterSalesResponse>(
      "/admin/after-sales?" + params.toString(),
      { signal: abort.signal },
    )
      .then((data) => {
        if (!abort.signal.aborted) {
          setError("");
          const sorted = [...data.rows].sort((a, b) => (stagePriority[a.stage] ?? 99) - (stagePriority[b.stage] ?? 99));
          setResult({ ...data, rows: sorted });
          setSelected((prev) => (prev && sorted.some((r) => r._id === prev) ? prev : sorted[0]?._id ?? ""));
        }
      })
      .catch((err) => {
        if (!abort.signal.aborted) setError(err.message);
      });
    return () => abort.abort();
  }, [request, queue, stage, page, revision]);

  const keyword = search.trim().toLowerCase();
  const visibleRows = (result?.rows ?? []).filter((r) => {
    if (!stage && queue === "open" && closedStages.has(r.stage)) return false;
    if (!stage && queue === "done" && !closedStages.has(r.stage)) return false;
    if (!keyword) return true;
    const reqCode = r._id.slice(-8).toLowerCase();
    const ordCode = r.order_id.slice(-8).toLowerCase();
    const names = r.lines.map((l) => l.name.toLowerCase()).join(" ");
    return reqCode.includes(keyword) || ordCode.includes(keyword) || names.includes(keyword);
  });

  const row = visibleRows.find((r) => r._id === selected) ?? visibleRows[0];
  const totalPages = result ? Math.max(1, Math.ceil(result.total / 25)) : 1;
  const openCount = result?.counts?.open;
  const doneCount = result?.counts?.done;
  const allCount = result?.counts?.all;

  return (
    <section className="admin-panel aftersales-shell" aria-label="Quản lý yêu cầu đổi trả">
      <div className="aftersales-topbar">
        <div>
          <h2>Danh sách yêu cầu đổi / trả</h2>
          <p className="admin-muted">
            {result
              ? `Đang xem ${visibleRows.length} yêu cầu${openCount !== undefined && openCount > 0 ? ` · Còn ${openCount} yêu cầu cần xử lý` : ""}`
              : "Đang tải danh sách yêu cầu…"}
          </p>
        </div>
        <div className="aftersales-filter-bar">
          <input
            type="search"
            className="aftersales-search"
            placeholder="Tìm mã yêu cầu, mã đơn, sản phẩm…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label className="aftersales-select-wrap">
            <span>Trạng thái</span>
            <select
              value={stage}
              onChange={(e) => {
                setPage(1);
                setStage(e.target.value);
                setResult(undefined);
              }}
            >
              <option value="">Tất cả trong mục này</option>
              {Object.entries(stageLabels).map(([s, label]) => (
                <option key={s} value={s}>{label}</option>
              ))}
            </select>
          </label>
          <button type="button" className="admin-inline-button" onClick={() => setRevision((n) => n + 1)}>
            Làm mới
          </button>
        </div>
      </div>

      <div className="aftersales-queue-tabs" role="tablist" aria-label="Hàng đợi xử lý đổi trả">
        <button
          type="button"
          role="tab"
          aria-selected={queue === "open" && !stage}
          className={`aftersales-queue-tab${queue === "open" && !stage ? " is-active" : ""}`}
          onClick={() => { setQueue("open"); setStage(""); setPage(1); setResult(undefined); }}
        >
          <span>Cần xử lý</span>
          {openCount !== undefined && (
            <strong className={openCount > 0 ? "is-alert" : ""}>{openCount}</strong>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={queue === "done" && !stage}
          className={`aftersales-queue-tab${queue === "done" && !stage ? " is-active" : ""}`}
          onClick={() => { setQueue("done"); setStage(""); setPage(1); setResult(undefined); }}
        >
          <span>Đã hoàn tất</span>
          {doneCount !== undefined && <strong>{doneCount}</strong>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={queue === "all" && !stage}
          className={`aftersales-queue-tab${queue === "all" && !stage ? " is-active" : ""}`}
          onClick={() => { setQueue("all"); setStage(""); setPage(1); setResult(undefined); }}
        >
          <span>Tất cả</span>
          {allCount !== undefined && <strong>{allCount}</strong>}
        </button>
      </div>

      {error ? (
        <AdminFeedback kind="error" message={error} onRetry={() => setRevision((n) => n + 1)} />
      ) : !result ? (
        <div className="aftersales-empty" role="status">Đang tải danh sách yêu cầu đổi trả…</div>
      ) : visibleRows.length === 0 ? (
        <div className="aftersales-empty">
          <strong>{queue === "open" && !stage && !keyword ? "Tuyệt vời! Không còn yêu cầu nào tồn đọng" : "Không có yêu cầu phù hợp"}</strong>
          <p>
            {queue === "open" && !stage && !keyword
              ? "Tất cả yêu cầu đổi trả của khách hàng đều đã được xử lý xong. Bạn có thể chuyển sang tab Đã hoàn tất để tra cứu lại."
              : "Thử xóa từ khóa tìm kiếm hoặc chuyển sang tab khác."}
          </p>
        </div>
      ) : (
        <div className="aftersales-layout">
          <div className="aftersales-list-col">
            <div className="aftersales-list" role="listbox" aria-label="Danh sách yêu cầu">
              {visibleRows.map((r) => {
                const isSelected = r._id === row?._id;
                const tone = stageTone[r.stage] ?? "neutral";
                const totalQty = r.lines.reduce((sum, l) => sum + l.quantity, 0);
                const isClosed = closedStages.has(r.stage);
                const isUrgent = urgentStages.has(r.stage);
                return (
                  <button
                    key={r._id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`aftersales-item${isSelected ? " is-active" : ""}${isClosed ? " is-closed" : ""}${isUrgent ? " is-urgent" : ""}`}
                    onClick={() => setSelected(r._id)}
                  >
                    <div className="aftersales-item-top">
                      <span className="aftersales-code">
                        {isUrgent && <i className="aftersales-urgent-dot" aria-hidden="true" />}
                        #{r._id.slice(-8).toUpperCase()}
                      </span>
                      <span className={`aftersales-badge tone-${tone}`}>{stageLabels[r.stage]}</span>
                    </div>
                    <strong className="aftersales-item-title">
                      {r.lines[0]?.name ?? "Sản phẩm đổi trả"}
                      {r.lines.length > 1 ? ` (+${r.lines.length - 1} món)` : ""}
                    </strong>
                    <div className="aftersales-item-meta">
                      <span className="aftersales-kind-chip">{r.kind === "exchange" ? "Đổi hàng" : "Trả hàng"}</span>
                      <span>SL: {totalQty}</span>
                      <span>Đơn #{r.order_id.slice(-8).toUpperCase()}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {result.total > 25 && (
              <div className="aftersales-pager">
                <button type="button" className="admin-inline-button" disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Trang trước
                </button>
                <span>Trang {page} / {totalPages}</span>
                <button type="button" className="admin-inline-button" disabled={page * 25 >= result.total} onClick={() => setPage(page + 1)}>
                  Trang sau
                </button>
              </div>
            )}
          </div>

          <div className="aftersales-detail-col">
            {row ? (
              <div className="aftersales-detail-card">
                <div className="aftersales-detail-head">
                  <div>
                    <div className="aftersales-detail-badges">
                      <span className="aftersales-kind-chip">{row.kind === "exchange" ? "Yêu cầu đổi hàng" : "Yêu cầu trả hàng"}</span>
                      <span className={`aftersales-badge tone-${stageTone[row.stage] ?? "neutral"}`}>
                        {stageLabels[row.stage]}
                      </span>
                    </div>
                    <h3>Yêu cầu #{row._id.slice(-8).toUpperCase()}</h3>
                  </div>
                  <a className="admin-inline-button" href={"#orders?search=" + row.order_id}>
                    Mở đơn gốc #{row.order_id.slice(-8).toUpperCase()} ↗
                  </a>
                </div>

                <div className="aftersales-tracking-wrap">
                  <ReturnTracking row={row} showActor />
                </div>

                {row.photos.length > 0 && (
                  <div className="aftersales-photos-block">
                    <h4>Ảnh minh chứng ({row.photos.length})</h4>
                    <div className="aftersales-photos-grid">
                      {row.photos.map((p, i) => (
                        <a className="aftersales-photo-link" href={resolveProductImage(p)} target="_blank" rel="noreferrer" key={p}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={resolveProductImage(p)} alt={"Ảnh minh chứng " + (i + 1)} />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <ReturnAction
                  key={row._id + row.stage}
                  row={row}
                  admin={admin}
                  request={request}
                  onSaved={() => setRevision((n) => n + 1)}
                />
              </div>
            ) : (
              <div className="aftersales-empty">
                <p>Chọn một yêu cầu ở cột bên trái để xem chi tiết và xử lý.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
