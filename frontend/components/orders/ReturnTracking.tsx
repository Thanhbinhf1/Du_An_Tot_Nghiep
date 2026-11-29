import { stageLabels, returnDate, type ReturnRecord, type Stage } from "@/lib/after-sale";
import { formatVnd } from "@/data/products";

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

const exchangeFlow: Array<{ key: Stage; label: string }> = [
  { key: "pending", label: "Gửi yêu cầu" },
  { key: "approved", label: "Đã duyệt" },
  { key: "awaiting_goods", label: "Chờ lấy hàng trả" },
  { key: "inspected", label: "Đã lấy & kiểm hàng" },
  { key: "exchange_shipping", label: "Đang giao hàng đổi" },
  { key: "exchanged", label: "Hoàn tất đổi hàng" },
];

const refundFlow: Array<{ key: Stage; label: string }> = [
  { key: "pending", label: "Gửi yêu cầu" },
  { key: "approved", label: "Đã duyệt" },
  { key: "awaiting_goods", label: "Chờ lấy hàng trả" },
  { key: "inspected", label: "Đã lấy & kiểm hàng" },
  { key: "awaiting_refund", label: "Chờ hoàn tiền" },
  { key: "refunded", label: "Đã hoàn tiền" },
];

function getFlowStepIndex(kind: ReturnRecord["kind"], stage: Stage): number {
  if (stage === "rejected") return -1;
  if (kind === "refund" && stage === "refund_failed") return 4;
  const flow = kind === "exchange" ? exchangeFlow : refundFlow;
  return flow.findIndex((step) => step.key === stage);
}

export default function ReturnTracking({ row, showActor = false }: { row: ReturnRecord; showActor?: boolean }) {
  const tone = stageTone[row.stage] ?? "neutral";
  const flow = row.kind === "exchange" ? exchangeFlow : refundFlow;
  const activeStepIndex = getFlowStepIndex(row.kind, row.stage);

  return (
    <article className="return-track-card">
      <div className="return-track-head">
        <div className="return-track-title-group">
          <span className="return-kind-pill">{row.kind === "exchange" ? "Đổi hàng" : "Trả hàng"}</span>
          <h4>Yêu cầu #{row._id.slice(-8).toUpperCase()}</h4>
        </div>
        <span className={`return-stage-pill tone-${tone}`}>{stageLabels[row.stage]}</span>
      </div>

      {/* Quy trình đổi / trả hàng trực quan theo từng mốc */}
      {row.stage === "rejected" ? (
        <div className="return-rejected-banner" role="status">
          <strong>Yêu cầu đổi / trả đã bị từ chối</strong>
          <p>Vui lòng xem ghi chú chi tiết ở phần lịch sử xử lý bên dưới hoặc liên hệ cửa hàng để được hỗ trợ.</p>
        </div>
      ) : (
        <div className="return-progress-wrap" aria-label="Quy trình xử lý đổi trả">
          <div className="return-progress-track">
            {flow.map((step, idx) => {
              const isDone = activeStepIndex > idx || (activeStepIndex === flow.length - 1 && idx === activeStepIndex);
              const isCurrent = activeStepIndex === idx && !isDone;
              const isError = row.stage === "refund_failed" && idx === 4;
              const stateClass = isError ? "is-error" : isDone ? "is-done" : isCurrent ? "is-active" : "is-todo";
              return (
                <div key={step.key} className={`return-progress-step ${stateClass}`}>
                  <div className="return-progress-node">
                    <span className="return-progress-dot">
                      {isError ? "!" : isDone ? "✓" : idx + 1}
                    </span>
                    {idx < flow.length - 1 && (
                      <span className={`return-progress-line${activeStepIndex > idx ? " is-filled" : ""}`} aria-hidden="true" />
                    )}
                  </div>
                  <span className="return-progress-label">
                    {isError ? "Hoàn tiền lỗi" : step.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ul className="return-track-items">
        {row.lines.map((l) => (
          <li key={l.detail} className="return-track-item">
            <div className="return-track-item-main">
              <strong>{l.name}</strong>
              <span className="return-track-item-meta">
                {l.size} / {l.color} · SL: ×{l.quantity}
              </span>
            </div>
            <div className="return-track-item-tags">
              {l.replacement_label && (
                <span className="return-replace-pill">Đổi sang: {l.replacement_label} {l.replacement_sku}</span>
              )}
              {l.damaged !== undefined && l.damaged > 0 && (
                <span className="return-damage-pill">Cách ly: {l.damaged}</span>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="return-track-info">
        <div className="return-track-row">
          <span>Lý do</span>
          <strong>
            {row.reason}
            {row.description ? ` — ${row.description}` : ""}
          </strong>
        </div>

        {row.kind === "refund" && (
          <div className="return-track-row">
            <span>{row.stage === "refunded" ? "Đã hoàn tiền" : "Tiền hoàn dự kiến"}</span>
            <strong className="return-track-amount">
              {formatVnd(row.amount)}
              {row.reference ? ` · Mã ${row.reference}` : ""}
            </strong>
          </div>
        )}

        {row.tracking && (
          <div className="return-track-row">
            <span>Mã vận đơn đổi hàng</span>
            <strong>{row.tracking}</strong>
          </div>
        )}
      </div>

      {row.stage === "awaiting_goods" && (
        <div className="return-track-callout">
          <strong>Hướng dẫn gửi / bàn giao hàng trả</strong>
          <p>{row.instructions || "Vui lòng đóng gói nguyên tem mác và bàn giao cho đơn vị vận chuyển hoặc liên hệ cửa hàng để được lấy hàng trả."}</p>
        </div>
      )}

      {row.history.length > 0 && (
        <div className="return-track-history">
          <span className="return-track-history-label">Nhật ký chi tiết</span>
          <ol className="return-timeline">
            {row.history.map((event, i) => (
              <li key={i} className={`return-timeline-item${i === row.history.length - 1 ? " is-latest" : ""}`}>
                <span className="return-timeline-dot" aria-hidden="true" />
                <div className="return-timeline-body">
                  <div className="return-timeline-top">
                    <strong>{stageLabels[event.stage]}</strong>
                    <time>{returnDate(event.at)}</time>
                  </div>
                  {(event.note || showActor) && (
                    <p>
                      {event.note}
                      {showActor && event.by ? `${event.note ? " · " : ""}${event.by}` : ""}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </article>
  );
}
