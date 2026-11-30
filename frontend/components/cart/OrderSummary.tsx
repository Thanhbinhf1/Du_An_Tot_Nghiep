import Link from "next/link";
import { formatVnd } from "@/data/products";
import type { AppliedOutfitCombo, OutfitUpsellHint } from "@/lib/cart-api";

export default function OrderSummary({
  total,
  checkout = false,
  itemCount = 1,
  comboDiscount = 0,
  appliedCombos = [],
  upsellHints = [],
}: {
  total: number;
  checkout?: boolean;
  itemCount?: number;
  comboDiscount?: number;
  appliedCombos?: AppliedOutfitCombo[];
  upsellHints?: OutfitUpsellHint[];
}) {
  const effectiveTotal = Math.max(0, total - comboDiscount);
  return (
    <aside className="summary-column">
      <div className="panel">
        <div className="summary-row">
          <strong>Giỏ hàng</strong>
          <strong>{itemCount} sản phẩm</strong>
        </div>
        <div className="summary-row">
          <span>Tạm tính tiền hàng</span>
          <span>{formatVnd(total)}</span>
        </div>
        {comboDiscount > 0 && (
          <div className="summary-row" style={{ color: "#0f6b4b", fontWeight: 600 }}>
            <span>
              Ưu đãi Combo bộ phối
              {appliedCombos.length > 0 && (
                <small style={{ display: "block", fontWeight: 400, color: "#4b5563" }}>
                  {appliedCombos.map((c) => `${c.title}${c.sets_count > 1 ? ` ×${c.sets_count}` : ""}`).join(", ")}
                </small>
              )}
            </span>
            <span>−{formatVnd(comboDiscount)}</span>
          </div>
        )}
        <div className="summary-row total">
          <span>{comboDiscount > 0 ? "Tạm tính sau ưu đãi Combo" : "Tạm tính"}</span>
          <span>{formatVnd(effectiveTotal)}</span>
        </div>
        {!checkout && <p className="small muted">Phí giao hàng và mã giảm giá được tính ở bước thanh toán.</p>}
      </div>
      {!checkout && upsellHints.length > 0 && (
        <div
          className="panel"
          style={{ marginTop: 12, background: "#f8fafc", borderColor: "#cbd5e1", display: "grid", gap: 8 }}
        >
          <strong style={{ fontSize: 13, color: "#0f6b4b" }}>Gợi ý nhận ưu đãi Combo bộ phối</strong>
          {upsellHints.map((hint) => (
            <div key={hint.outfit_id} style={{ fontSize: 12.5, lineHeight: 1.5, color: "#334155" }}>
              Thêm <strong>{hint.missing_product_names.join(" + ")}</strong> để đủ bộ{" "}
              <Link
                href={`/outfit?bo-phoi=${encodeURIComponent(hint.outfit_id)}#shop-the-look`}
                style={{ textDecoration: "underline", fontWeight: 600, color: "#111" }}
              >
                {hint.title}
              </Link>{" "}
              và được giảm tự động{" "}
              <strong style={{ color: "#e60012" }}>
                {hint.discount_type === "percent" ? `${hint.discount_value}%` : formatVnd(hint.discount_value)}
              </strong>
              .
            </div>
          ))}
        </div>
      )}
      {!checkout && (
        <Link className="pill-button dark cart-checkout-button" href="/checkout">
          Tiến hành thanh toán
        </Link>
      )}
    </aside>
  );
}
