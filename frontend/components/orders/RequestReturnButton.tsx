"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { formatOrderDate } from "@/lib/order-date";
import Link from "next/link";
import { API_BASE_URL, authenticatedHeaders, readApiResponse, resolveProductImage } from "@/lib/api";
import { formatVnd } from "@/data/products";
import type { ReturnOptions, ReturnRecord } from "@/lib/after-sale";
import ReturnTracking from "./ReturnTracking";
import FashionImage from "@/components/product/FashionImage";

const steps = ["Sản phẩm", "Hình thức", "Lý do & ảnh", "Xác nhận", "Hoàn tất"];

const FALLBACK_EXCHANGE_REASONS = [
  "Mặc chật, cần đổi size lớn hơn",
  "Mặc rộng, cần đổi size nhỏ hơn",
  "Chiều dài / form dáng chưa vừa vặn",
  "Muốn đổi sang màu sắc khác phù hợp hơn",
  "Đặt nhầm size hoặc nhầm màu khi thanh toán",
  "Shop giao nhầm size hoặc nhầm màu",
  "Khác",
];

const FALLBACK_REFUND_REASONS = [
  "Sản phẩm bị lỗi đường may, rách hoặc hỏng khóa",
  "Sản phẩm bị ố bẩn, phai màu hoặc lỗi vải",
  "Giao sai mẫu sản phẩm đã đặt",
  "Thiếu sản phẩm hoặc thiếu phụ kiện đi kèm",
  "Chất liệu / kiểu dáng thực tế không đúng mô tả",
  "Sản phẩm hư hại trong quá trình vận chuyển",
  "Khác",
];

type ExchangeMode = "size" | "color" | "both";

export default function RequestReturnButton({ orderId, token }: { orderId: string; token: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const lock = useRef(false);
  const [data, setData] = useState<ReturnOptions>();
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<"exchange" | "refund">("exchange");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [variants, setVariants] = useState<Record<string, string>>({});
  const [exchangeModes, setExchangeModes] = useState<Record<string, ExchangeMode>>({});
  const [chosenColors, setChosenColors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [conditions, setConditions] = useState(false);
  const [amount, setAmount] = useState(0);
  const [submitted, setSubmitted] = useState<ReturnRecord>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = API_BASE_URL + "/orders/" + orderId + "/after-sales";

  const reload = useCallback(async (signal?: AbortSignal) => {
    const result = await readApiResponse<ReturnOptions>(
      await fetch(path, { headers: authenticatedHeaders(token), signal, cache: "no-store" }),
    );
    if (!signal?.aborted) setData(result);
  }, [path, token]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => reload(controller.signal)).catch((err) => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [reload]);

  const selected = data?.lines.filter((l) => quantities[l.detail] > 0) ?? [];
  const lines = selected.map((l) => ({ detail: l.detail, quantity: quantities[l.detail], replacement: variants[l.detail] }));
  const blocked = busy || uploading;
  const activeReasons = kind === "exchange"
    ? (data?.exchangeReasons?.length ? data.exchangeReasons : FALLBACK_EXCHANGE_REASONS)
    : (data?.refundReasons?.length ? data.refundReasons : FALLBACK_REFUND_REASONS);

  function open() {
    setDialogOpen(true);
    setStep(0);
    setError("");
    setSubmitted(undefined);
    setQuantities({});
    setVariants({});
    setExchangeModes({});
    setChosenColors({});
    setReason("");
    setDescription("");
    setPhotos([]);
    setConditions(false);
    dialog.current?.showModal();
  }

  function selectKind(nextKind: "exchange" | "refund") {
    if (nextKind !== kind) {
      setKind(nextKind);
      setReason("");
      setError("");
    }
  }

  async function handleUploadPhotos(files: FileList | null) {
    if (!files || !files.length || !token) return;
    const remaining = 3 - photos.length;
    if (remaining <= 0) {
      setError("Tối đa đính kèm 3 ảnh minh chứng.");
      return;
    }
    setUploading(true);
    setError("");
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, remaining)) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          throw new Error("Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.");
        }
        if (file.size > 5 * 1024 * 1024) {
          throw new Error("Mỗi ảnh tối đa 5 MB.");
        }
        const formData = new FormData();
        formData.append("image", file);
        const res = await fetch(`${API_BASE_URL}/reviews/upload-image`, {
          method: "POST",
          headers: authenticatedHeaders(token),
          body: formData,
        });
        const uploadedData = await readApiResponse<{ url: string }>(res);
        if (uploadedData?.url) uploaded.push(uploadedData.url);
      }
      if (uploaded.length) setPhotos((prev) => [...prev, ...uploaded].slice(0, 3));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tải ảnh lên.");
    } finally {
      setUploading(false);
    }
  }

  async function advance(event: FormEvent) {
    event.preventDefault();
    if (lock.current || uploading || !data) return;
    setError("");
    if (step === 0 && !selected.length) {
      setError("Vui lòng chọn ít nhất một sản phẩm cần đổi hoặc trả.");
      return;
    }
    if (step === 1 && kind === "exchange") {
      const missing = selected.find((l) => !variants[l.detail]);
      if (missing) {
        setError(`Vui lòng chọn size / màu muốn đổi cho "${missing.name}".`);
        return;
      }
    }
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const draft = { kind, reason, description, photos, conditions, lines, amount };
      const storageKey = "return-submit:" + orderId;
      const fingerprint = JSON.stringify(draft);
      let key = "";
      if (step === 3) {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
        key = saved?.fingerprint === fingerprint ? saved.key : crypto.randomUUID();
        sessionStorage.setItem(storageKey, JSON.stringify({ key, fingerprint }));
      }
      const init = {
        method: "POST",
        headers: { ...authenticatedHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify({ key, ...draft }),
      };
      if (step === 2) {
        const priced = await readApiResponse<{ amount: number }>(await fetch(path + "/quote", init));
        setAmount(priced.amount);
        setStep(3);
      } else {
        const row = await readApiResponse<ReturnRecord>(await fetch(path, init));
        sessionStorage.removeItem(storageKey);
        setSubmitted(row);
        setStep(4);
        await reload();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xử lý. Vui lòng thử lại.");
      await reload().catch(() => undefined);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section id="doi-tra" className="return-section" aria-label="Đổi trả đơn hàng">
      <div className="return-section-actions">
        {data && <p>Hạn đổi/trả · {formatOrderDate(data.deadline)}. {data.reason}</p>}
        {data?.eligible && (
          <button type="button" className="pill-button small-pill" onClick={open}>
            Yêu cầu đổi / trả hàng
          </button>
        )}
        {!!data?.requests.length && (
          <button
            type="button"
            className="pill-button small-pill"
            onClick={() => void reload().catch((err) => setError(err.message))}
          >
            ↻ Cập nhật tiến trình
          </button>
        )}
      </div>

      {error && !dialogOpen && (
        <div className="return-inline-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void reload().then(() => setError("")).catch((err) => setError(err.message))}
          >
            Thử lại
          </button>
        </div>
      )}

      {!!data?.requests.length && (
        <div className="return-requests-list">
          {data.requests.map((row) => <ReturnTracking key={row._id} row={row} />)}
        </div>
      )}

      <dialog
        ref={dialog}
        onClose={() => setDialogOpen(false)}
        className="cancel-order-dialog return-wizard-dialog"
        aria-labelledby={title}
        onCancel={(e) => { if (blocked) e.preventDefault(); }}
      >
        <div className="cancel-order-sheet return-wizard-sheet">
          <header className="cancel-order-header">
            <div>
              <h2 id={title}>Yêu cầu đổi / trả hàng</h2>
              <p className="cancel-order-sub">
                Bước {step + 1} / {steps.length} · {steps[step]}
              </p>
            </div>
            <button
              type="button"
              className="cancel-order-close"
              disabled={blocked}
              aria-label="Đóng"
              onClick={() => dialog.current?.close()}
            >
              ×
            </button>
          </header>

          <div className="return-stepper" aria-label="Tiến độ yêu cầu đổi trả">
            {steps.map((label, idx) => {
              const state = idx < step ? "done" : idx === step ? "active" : "todo";
              return (
                <div key={label} className={`return-step is-${state}`}>
                  <span className="return-step-dot">{idx < step ? "✓" : idx + 1}</span>
                  <span className="return-step-label">{label}</span>
                </div>
              );
            })}
          </div>

          {step === 4 && submitted ? (
            <>
              <div className="return-wizard-body">
                <div className="return-success-banner" role="status">
                  <span className="return-success-icon" aria-hidden="true">✓</span>
                  <div>
                    <strong>Đã gửi yêu cầu đổi / trả thành công!</strong>
                    <p>Cửa hàng sẽ xác nhận và cập nhật tiến trình trực tiếp tại đơn hàng của bạn.</p>
                  </div>
                </div>
                <ReturnTracking row={submitted} />
              </div>
              <footer className="return-wizard-footer">
                <span />
                <button type="button" className="pill-button dark" onClick={() => dialog.current?.close()}>
                  Hoàn tất &amp; Đóng
                </button>
              </footer>
            </>
          ) : (
            <form onSubmit={advance} className="return-wizard-form">
              <div className="return-wizard-body">
                {error && <p role="alert" className="cancel-order-error">{error}</p>}

                {step === 0 && (
                  <div className="return-product-list">
                    <p className="return-step-hint">Chọn sản phẩm và số lượng bạn muốn đổi hoặc trả:</p>
                    {data?.lines.map((l) => {
                      const qty = quantities[l.detail] ?? 0;
                      const isChecked = qty > 0;
                      return (
                        <div
                          key={l.detail}
                          className={`return-product-card${isChecked ? " is-selected" : ""}${!l.available ? " is-disabled" : ""}`}
                        >
                          <label className="return-product-check">
                            <input
                              type="checkbox"
                              disabled={!l.available}
                              checked={isChecked}
                              onChange={(e) => setQuantities({ ...quantities, [l.detail]: e.target.checked ? 1 : 0 })}
                            />
                            <span className="return-product-thumb">
                              <FashionImage src={resolveProductImage(l.image)} sizes="56px" alt="" />
                            </span>
                            <span className="return-product-info">
                              <strong>{l.name}</strong>
                              <span className="return-product-variant">{l.size} / {l.color}</span>
                              <span className="return-product-stock">
                                Đã mua {l.bought} · {l.available > 0 ? `Có thể chọn tối đa ${l.available}` : "Không thể chọn thêm"}
                              </span>
                            </span>
                          </label>

                          {isChecked && (
                            <div className="return-qty-row">
                              <span>Số lượng đổi / trả</span>
                              <div className="return-qty-stepper">
                                <button
                                  type="button"
                                  aria-label={`Giảm số lượng ${l.name}`}
                                  disabled={qty <= 1}
                                  onClick={() => setQuantities({ ...quantities, [l.detail]: Math.max(1, qty - 1) })}
                                >
                                  −
                                </button>
                                <span>{qty}</span>
                                <button
                                  type="button"
                                  aria-label={`Tăng số lượng ${l.name}`}
                                  disabled={qty >= l.available}
                                  onClick={() => setQuantities({ ...quantities, [l.detail]: Math.min(l.available, qty + 1) })}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {step === 1 && (
                  <div className="return-kind-step">
                    <p className="return-step-hint">Chọn hình thức xử lý phù hợp với nhu cầu của bạn:</p>
                    <div className="return-kind-grid">
                      <button
                        type="button"
                        className={`return-kind-card${kind === "exchange" ? " is-selected" : ""}`}
                        onClick={() => selectKind("exchange")}
                      >
                        <strong>Đổi size / màu sắc</strong>
                        <span>Đổi sang biến thể cùng giá mua và còn sẵn hàng trong kho.</span>
                      </button>
                      {data?.canRefund && (
                        <button
                          type="button"
                          className={`return-kind-card${kind === "refund" ? " is-selected" : ""}`}
                          onClick={() => selectKind("refund")}
                        >
                          <strong>Trả hàng &amp; hoàn tiền</strong>
                          <span>Gửi lại sản phẩm để cửa hàng kiểm tra và hoàn tiền.</span>
                        </button>
                      )}
                    </div>

                    {kind === "exchange" && (
                      <div className="return-variant-group">
                        <p className="return-step-note">Chỉ áp dụng đổi sang biến thể có cùng giá mua và còn đủ tồn kho.</p>
                        {selected.map((l) => {
                          const availableOptions = l.options.filter((v) => v.stock >= quantities[l.detail]);
                          const sameColor = availableOptions.filter((v) => v.color.toLowerCase() === l.color.toLowerCase());
                          const sameSize = availableOptions.filter((v) => v.size.toLowerCase() === l.size.toLowerCase());
                          const allColors = [...new Set(availableOptions.map((v) => v.color))];
                          const defaultMode: ExchangeMode = sameColor.length > 0 ? "size" : sameSize.length > 0 ? "color" : "both";
                          const mode = exchangeModes[l.detail] ?? defaultMode;
                          const pickedColor = chosenColors[l.detail] ?? (allColors.includes(l.color) ? l.color : allColors[0] ?? "");
                          const bothSizes = availableOptions.filter((v) => v.color === pickedColor);
                          const pickedVariant = availableOptions.find((v) => v.id === variants[l.detail]);

                          return (
                            <div className="return-variant-card" key={l.detail}>
                              <div className="return-variant-card-head">
                                <strong>{l.name}</strong>
                                <span className="return-bought-pill">
                                  Đã mua: {l.color} · Size {l.size} (×{quantities[l.detail]})
                                </span>
                              </div>

                              {availableOptions.length === 0 ? (
                                <small className="return-field-warn">Hiện không còn biến thể cùng giá đủ số lượng để đổi.</small>
                              ) : (
                                <>
                                  <div className="return-mode-tabs" role="tablist">
                                    {sameColor.length > 0 && (
                                      <button
                                        type="button"
                                        className={mode === "size" ? "is-active" : ""}
                                        onClick={() => {
                                          setExchangeModes((prev) => ({ ...prev, [l.detail]: "size" }));
                                          setVariants((prev) => ({ ...prev, [l.detail]: "" }));
                                        }}
                                      >
                                        Đổi size (giữ màu {l.color})
                                      </button>
                                    )}
                                    {sameSize.length > 0 && (
                                      <button
                                        type="button"
                                        className={mode === "color" ? "is-active" : ""}
                                        onClick={() => {
                                          setExchangeModes((prev) => ({ ...prev, [l.detail]: "color" }));
                                          setVariants((prev) => ({ ...prev, [l.detail]: "" }));
                                        }}
                                      >
                                        Đổi màu (giữ size {l.size})
                                      </button>
                                    )}
                                    {allColors.length > 1 && (
                                      <button
                                        type="button"
                                        className={mode === "both" ? "is-active" : ""}
                                        onClick={() => {
                                          setExchangeModes((prev) => ({ ...prev, [l.detail]: "both" }));
                                          setVariants((prev) => ({ ...prev, [l.detail]: "" }));
                                        }}
                                      >
                                        Đổi cả màu &amp; size
                                      </button>
                                    )}
                                  </div>

                                  {mode === "size" && (
                                    <div className="return-pill-section">
                                      <span className="return-pill-label">Chọn size mới (màu {l.color}):</span>
                                      <div className="return-pill-grid">
                                        {sameColor.map((v) => (
                                          <button
                                            key={v.id}
                                            type="button"
                                            className={`return-opt-pill${variants[l.detail] === v.id ? " is-selected" : ""}`}
                                            onClick={() => setVariants((prev) => ({ ...prev, [l.detail]: v.id }))}
                                          >
                                            Size {v.size}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {mode === "color" && (
                                    <div className="return-pill-section">
                                      <span className="return-pill-label">Chọn màu mới (size {l.size}):</span>
                                      <div className="return-pill-grid">
                                        {sameSize.map((v) => (
                                          <button
                                            key={v.id}
                                            type="button"
                                            className={`return-opt-pill${variants[l.detail] === v.id ? " is-selected" : ""}`}
                                            onClick={() => setVariants((prev) => ({ ...prev, [l.detail]: v.id }))}
                                          >
                                            {v.color}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {mode === "both" && (
                                    <div className="return-pill-section">
                                      <span className="return-pill-label">1. Chọn màu:</span>
                                      <div className="return-pill-grid">
                                        {allColors.map((colorName) => (
                                          <button
                                            key={colorName}
                                            type="button"
                                            className={`return-opt-pill${pickedColor === colorName ? " is-selected" : ""}`}
                                            onClick={() => {
                                              setChosenColors((prev) => ({ ...prev, [l.detail]: colorName }));
                                              setVariants((prev) => ({ ...prev, [l.detail]: "" }));
                                            }}
                                          >
                                            {colorName}
                                          </button>
                                        ))}
                                      </div>
                                      <span className="return-pill-label" style={{ marginTop: 6 }}>2. Chọn size ({pickedColor}):</span>
                                      <div className="return-pill-grid">
                                        {bothSizes.map((v) => (
                                          <button
                                            key={v.id}
                                            type="button"
                                            className={`return-opt-pill${variants[l.detail] === v.id ? " is-selected" : ""}`}
                                            onClick={() => setVariants((prev) => ({ ...prev, [l.detail]: v.id }))}
                                          >
                                            Size {v.size}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {pickedVariant && (
                                    <div className="return-picked-summary">
                                      ✓ Đổi sang: <strong>{pickedVariant.color} · Size {pickedVariant.size}</strong>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {step === 2 && (
                  <div className="return-reason-step">
                    <label className="return-field">
                      <span>{kind === "exchange" ? "Lý do đổi hàng *" : "Lý do trả hàng & hoàn tiền *"}</span>
                      <select required value={reason} onChange={(e) => setReason(e.target.value)}>
                        <option value="">Chọn lý do phù hợp</option>
                        {activeReasons.map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </label>

                    <label className="return-field">
                      <span>Mô tả chi tiết {reason === "Khác" ? "*" : "(tùy chọn)"}</span>
                      <textarea
                        rows={3}
                        required={reason === "Khác"}
                        maxLength={1000}
                        placeholder={
                          kind === "exchange"
                            ? "VD: Mặc hơi chật vai, muốn đổi lên 1 size cho thoải mái hơn…"
                            : "VD: Sản phẩm bị bung chỉ ở gấu áo / nhận sai mẫu so với đơn đặt…"
                        }
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                      />
                    </label>

                    <div className="return-field">
                      <span>Ảnh minh chứng (tùy chọn, tối đa 3 ảnh · ≤ 5MB/ảnh)</span>
                      <div className="return-upload-row">
                        <label className={`return-upload-btn${blocked || photos.length >= 3 ? " is-disabled" : ""}`}>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            disabled={blocked || photos.length >= 3}
                            onChange={(e) => { void handleUploadPhotos(e.target.files); e.target.value = ""; }}
                          />
                          <span>{uploading ? "Đang tải ảnh…" : `📷 Tải ảnh lên (${photos.length}/3)`}</span>
                        </label>
                      </div>
                      {photos.length > 0 && (
                        <div className="return-photo-previews">
                          {photos.map((url, i) => (
                            <div key={url} className="return-photo-thumb">
                              <a href={resolveProductImage(url)} target="_blank" rel="noreferrer" aria-label={`Xem ảnh ${i + 1}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={resolveProductImage(url)} alt={`Ảnh minh chứng ${i + 1}`} />
                              </a>
                              <button
                                type="button"
                                className="return-photo-remove"
                                aria-label={`Xóa ảnh ${i + 1}`}
                                onClick={() => setPhotos(photos.filter((p) => p !== url))}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <label className="return-confirm-check">
                      <input
                        required
                        type="checkbox"
                        checked={conditions}
                        onChange={(e) => setConditions(e.target.checked)}
                      />
                      <span>
                        Tôi xác nhận sản phẩm còn nguyên tem mác và đáp ứng{" "}
                        <Link href="/returns" target="_blank">điều kiện đổi trả</Link> của cửa hàng. *
                      </span>
                    </label>
                  </div>
                )}

                {step === 3 && (
                  <div className="return-review-card">
                    <div className="return-review-head">
                      <span className="return-kind-pill">
                        {kind === "refund" ? "Trả hàng & hoàn tiền" : "Đổi size / màu sắc"}
                      </span>
                      <strong>Kiểm tra thông tin trước khi gửi</strong>
                    </div>

                    <ul className="return-track-items">
                      {selected.map((l) => {
                        const v = l.options.find((opt) => opt.id === variants[l.detail]);
                        return (
                          <li key={l.detail} className="return-track-item">
                            <div className="return-track-item-main">
                              <strong>{l.name}</strong>
                              <span className="return-track-item-meta">{l.size} / {l.color} · SL: ×{quantities[l.detail]}</span>
                            </div>
                            {kind === "exchange" && v && (
                              <span className="return-replace-pill">Đổi sang: {v.color} · Size {v.size}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    <div className="return-track-info">
                      <div className="return-track-row">
                        <span>Lý do</span>
                        <strong>{reason}{description ? ` — ${description}` : ""}</strong>
                      </div>
                      {photos.length > 0 && (
                        <div className="return-track-row">
                          <span>Ảnh đính kèm</span>
                          <strong>{photos.length} ảnh minh chứng</strong>
                        </div>
                      )}
                      {kind === "refund" && (
                        <div className="return-track-row">
                          <span>Tiền hàng dự kiến hoàn</span>
                          <strong className="return-track-amount">{formatVnd(amount)}</strong>
                        </div>
                      )}
                    </div>

                    {data?.instructions && (
                      <div className="return-track-callout">
                        <strong>Lưu ý gửi hàng</strong>
                        <p>{data.instructions}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <footer className="return-wizard-footer">
                {step > 0 ? (
                  <button
                    type="button"
                    className="pill-button"
                    disabled={blocked}
                    onClick={() => { setError(""); setStep(step - 1); }}
                  >
                    ← Quay lại
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pill-button"
                    disabled={blocked}
                    onClick={() => dialog.current?.close()}
                  >
                    Đóng
                  </button>
                )}
                <button type="submit" className="pill-button dark" disabled={blocked}>
                  {busy ? "Đang xử lý…" : step === 3 ? "Xác nhận gửi yêu cầu" : "Tiếp tục →"}
                </button>
              </footer>
            </form>
          )}
        </div>
      </dialog>
    </section>
  );
}
