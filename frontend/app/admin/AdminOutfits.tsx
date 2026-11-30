"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { resolveProductImage } from "@/lib/api";
import { garmentKeys, garmentMeasurements, measurements, sizeGenderLabel, sizeGenders, sizePresetsForGender, type SizeGender, type SizeRow } from "@/lib/size-guide";
import type { AdminPaginatedRequest, AdminRequest } from "./ProductVariantsManager";

type OutfitItem = {
  _id: string;
  display_order: number;
  product_id?: {
    _id: string;
    name: string;
    slug: string;
  } | null;
};

type Outfit = {
  _id: string;
  title: string;
  description?: string;
  style?: string;
  occasion?: string;
  gallery?: string[];
  image: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  is_active: boolean;
  items: OutfitItem[];
};

type SizeRule = SizeRow & {
  _id: string;
  category_id?: {
    _id: string;
    name: string;
    slug: string;
  } | null;
  product_id?: { _id: string; name: string } | null;
  scope?: "product";
};

type SimpleProduct = {
  _id: string;
  name: string;
  slug: string;
  image?: string;
  images?: { image_url: string; is_primary?: boolean }[];
};

const OUTFIT_STYLE_PRESETS = ["Tối giản", "Công sở", "Năng động", "Dạo phố", "Thanh lịch", "Đường phố"];
const OUTFIT_OCCASION_PRESETS = ["Đi làm", "Đi chơi", "Cuối tuần", "Du lịch", "Dự tiệc"];

function getProductThumb(product: SimpleProduct): string {
  const primary = product.images?.find((img) => img.is_primary) ?? product.images?.[0];
  const raw = primary?.image_url || product.image || "";
  return raw ? resolveProductImage(raw) : "";
}

type SimpleCategory = {
  _id: string;
  name: string;
  slug: string;
  status?: boolean;
  effective_visible?: boolean;
};

const blankOutfitForm = {
  title: "",
  description: "",
  style: "",
  occasion: "",
  galleryText: "",
  image: "",
  discount_type: "percent" as "percent" | "fixed",
  discount_value: 10,
  is_active: true,
  product_ids: [] as string[],
};

const blankSizeRuleForm: SizeRow & { category_id: string; product_id: string; gender: SizeGender } = {
  category_id: "",
  product_id: "",
  gender: "",
  size: "",
  fit_type: "Regular",
};

export default function AdminOutfits({ request, paginatedRequest, isAdmin }: { request: AdminRequest; paginatedRequest: AdminPaginatedRequest; isAdmin: boolean }) {
  const [activeSubTab, setActiveSubTab] = useState<"outfits" | "size">("outfits");
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [sizeRules, setSizeRules] = useState<SizeRule[]>([]);
  const [products, setProducts] = useState<SimpleProduct[]>([]);
  const [categories, setCategories] = useState<SimpleCategory[]>([]);

  const [outfitForm, setOutfitForm] = useState(blankOutfitForm);
  const [editingOutfitId, setEditingOutfitId] = useState<string | null>(null);
  const [outfitProductQuery, setOutfitProductQuery] = useState("");
  const [galleryUrlInput, setGalleryUrlInput] = useState("");
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [editingSizeId, setEditingSizeId] = useState("");
  const [sizeForm, setSizeForm] = useState(blankSizeRuleForm);
  const [sizeScope, setSizeScope] = useState<"category" | "product">("category");
  const [sizeInputTab, setSizeInputTab] = useState<"garment" | "body">("garment");
  const [sizeTableTab, setSizeTableTab] = useState<"garment" | "body">("garment");
  const [sizeUnit, setSizeUnit] = useState<"cm" | "inch">("cm");
  const [sizeGenderFilter, setSizeGenderFilter] = useState<"ALL" | SizeGender>("ALL");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadProducts = useCallback(async (signal?: AbortSignal) => {
    const products: SimpleProduct[] = [];
    let page = 1;
    let totalPages: number;
    do {
      const path = isAdmin ? "/products/admin" : "/products";
      const result = await paginatedRequest<SimpleProduct[]>(`${path}?limit=100&page=${page}`, { signal });
      products.push(...result.data);
      totalPages = result.pagination?.totalPages ?? 1;
      page += 1;
    } while (page <= totalPages);
    return products;
  }, [isAdmin, paginatedRequest]);

  const fetchData = useCallback((signal?: AbortSignal) =>
    Promise.all([
        request<Outfit[]>("/admin/outfits", { signal }),
        request<SizeRule[]>("/admin/size-recommendations", { signal }),
        loadProducts(signal),
        request<SimpleCategory[]>("/categories", { signal }),
    ]).then(([outfitData, sizeData, prodData, catData]) => {
      if (signal?.aborted) return;
      const visibleCategories = catData.filter((c) => c.status !== false && c.effective_visible !== false);
      setOutfits(outfitData);
      setSizeRules(sizeData);
      setProducts(prodData);
      setCategories(visibleCategories);
      setSizeForm((prev) => {
        if (prev.category_id && visibleCategories.some((c) => c._id === prev.category_id)) return prev;
        return visibleCategories[0] ? { ...prev, category_id: visibleCategories[0]._id } : prev;
      });
    }).catch((err: unknown) => {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : "Không thể tải dữ liệu.");
    }).finally(() => { if (!signal?.aborted) setLoading(false); }),
  [loadProducts, request]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchData(controller.signal);
    return () => controller.abort();
  }, [fetchData]);

  const handleSaveOutfit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || uploadingMedia) return;
    if (!outfitForm.image.trim()) {
      setError("Vui lòng tải ảnh đại diện Lookbook hoặc dán đường dẫn ảnh.");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await request(`/admin/outfits${editingOutfitId ? `/${editingOutfitId}` : ""}`, {
        method: editingOutfitId ? "PUT" : "POST",
        body: JSON.stringify({ ...outfitForm, gallery: [...new Set(outfitForm.galleryText.split("\n").map((line) => line.trim()).filter(Boolean))] }),
      });
      setSuccess(editingOutfitId ? "Đã cập nhật Lookbook Outfit." : "Đã tạo Outfit mới.");
      setOutfitForm(blankOutfitForm);
      setEditingOutfitId(null);
      setGalleryUrlInput("");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lưu Outfit thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const uploadOutfitImages = async (files: FileList | null, target: "cover" | "gallery") => {
    if (!files?.length || uploadingMedia) return;
    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    const selected = Array.from(files);
    for (const file of selected) {
      if (!validTypes.includes(file.type)) {
        setError("Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError("Mỗi ảnh Lookbook tối đa 5 MB.");
        return;
      }
    }
    setUploadingMedia(true);
    setError("");
    try {
      const uploadedUrls: string[] = [];
      const toUpload = target === "cover" ? selected.slice(0, 1) : selected;
      for (const file of toUpload) {
        const body = new FormData();
        body.append("image", file);
        const result = await request<{ url: string }>("/admin/uploads", { method: "POST", body });
        uploadedUrls.push(result.url);
      }
      if (target === "cover" && uploadedUrls[0]) {
        setOutfitForm((prev) => ({ ...prev, image: uploadedUrls[0] }));
      } else if (target === "gallery" && uploadedUrls.length) {
        setOutfitForm((prev) => {
          const existing = prev.galleryText.split("\n").map((line) => line.trim()).filter(Boolean);
          const merged = [...new Set([...existing, ...uploadedUrls])];
          return { ...prev, galleryText: merged.join("\n") };
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải ảnh lên.");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleDeleteOutfit = async (id: string) => {
    if (!window.confirm("Bạn chắc chắn muốn xóa bộ phối Outfit này?")) return;
    setBusy(true);
    setError("");
    try {
      await request(`/admin/outfits/${id}`, { method: "DELETE" });
      setSuccess("Đã xóa bộ phối Outfit.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa Outfit.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSizeRule = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await request(editingSizeId ? `/admin/size-recommendations/${editingSizeId}` : "/admin/size-recommendations", {
        method: editingSizeId ? "PUT" : "POST",
        body: JSON.stringify({
          ...sizeForm,
          product_id: sizeScope === "product" ? sizeForm.product_id : "",
          gender: sizeScope === "category" ? (sizeForm.gender ?? "") : "",
        }),
      });
      setSuccess(editingSizeId ? "Đã cập nhật quy tắc tư vấn size." : "Đã thêm quy tắc tư vấn size.");
      resetSizeForm();
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Thêm quy tắc thất bại.");
    } finally {
      setBusy(false);
    }
  };

  function resetSizeForm() {
    setEditingSizeId("");
    setSizeScope("category");
    setSizeForm({ ...blankSizeRuleForm, category_id: categories[0]?._id ?? "" });
  }

  const handleDeleteSizeRule = async (id: string) => {
    if (!window.confirm("Bạn chắc chắn muốn xóa quy tắc gợi ý size này?")) return;
    setBusy(true);
    setError("");
    try {
      await request(`/admin/size-recommendations/${id}`, { method: "DELETE" });
      setSuccess("Đã xóa quy tắc gợi ý size.");
      if (id === editingSizeId) resetSizeForm();
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa quy tắc.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-outfits-page">
      <div className="admin-order-tabs" style={{ marginBottom: "20px" }}>
        <button
          type="button"
          className={`order-tab-btn ${activeSubTab === "outfits" ? "active" : ""}`}
          onClick={() => setActiveSubTab("outfits")}
        >
          ✨ Bộ phối đồ Lookbook (Mix & Match)
        </button>
        <button
          type="button"
          className={`order-tab-btn ${activeSubTab === "size" ? "active" : ""}`}
          onClick={() => setActiveSubTab("size")}
        >
          📏 Bảng quy tắc tư vấn size thông minh
        </button>
      </div>

      {error && <p className="admin-alert">{error}</p>}
      {success && <p className="admin-success">{success}</p>}

      {/* 1. OUTFIT LOOKBOOK TAB */}
      {activeSubTab === "outfits" && (() => {
        const galleryItems = [...new Set(outfitForm.galleryText.split("\n").map((line) => line.trim()).filter(Boolean))];
        const selectedProducts = outfitForm.product_ids
          .map((id) => products.find((p) => p._id === id))
          .filter((p): p is SimpleProduct => Boolean(p));
        const normalizedQuery = outfitProductQuery.trim().toLocaleLowerCase("vi");
        const filteredProducts = normalizedQuery
          ? products.filter((p) => p.name.toLocaleLowerCase("vi").includes(normalizedQuery))
          : products;

        const toggleProduct = (id: string) => {
          setOutfitForm((prev) => ({
            ...prev,
            product_ids: prev.product_ids.includes(id)
              ? prev.product_ids.filter((item) => item !== id)
              : [...prev.product_ids, id],
          }));
        };

        const addGalleryUrl = () => {
          const url = galleryUrlInput.trim();
          if (!url) return;
          const merged = [...new Set([...galleryItems, url])];
          setOutfitForm((prev) => ({ ...prev, galleryText: merged.join("\n") }));
          setGalleryUrlInput("");
        };

        const removeGalleryUrl = (url: string) => {
          const remaining = galleryItems.filter((item) => item !== url);
          setOutfitForm((prev) => ({ ...prev, galleryText: remaining.join("\n") }));
        };

        return (
          <>
            {isAdmin ? (
            <form onSubmit={handleSaveOutfit} className="outfit-builder-grid">
              {/* LEFT COLUMN: INFO & PRODUCT PICKER */}
              <div className="outfit-builder-main">
                <div className="outfit-card">
                  <div className="outfit-card-head">
                    <div>
                      <h3>{editingOutfitId ? "Cập nhật bộ phối Lookbook" : "Tạo bộ phối Lookbook mới"}</h3>
                      <p>Thiết lập thông tin hiển thị cho trang Mix &amp; Match. Giỏ hàng tự tính theo giá biến thể từng món.</p>
                    </div>
                    {editingOutfitId && (
                      <button
                        type="button"
                        className="admin-inline-button"
                        onClick={() => {
                          setEditingOutfitId(null);
                          setOutfitForm(blankOutfitForm);
                          setGalleryUrlInput("");
                        }}
                      >
                        Tạo mới
                      </button>
                    )}
                  </div>

                  <div className="outfit-field-grid">
                    <label className="outfit-field is-wide">
                      <span>Tên bộ phối Lookbook *</span>
                      <input
                        type="text"
                        required
                        placeholder="VD: Set Năng Động Dạo Phố Mùa Hè"
                        value={outfitForm.title}
                        onChange={(e) => setOutfitForm({ ...outfitForm, title: e.target.value })}
                      />
                    </label>

                    <div className="outfit-field">
                      <span>Phong cách (dùng để lọc)</span>
                      <input
                        type="text"
                        maxLength={60}
                        placeholder="VD: Tối giản, Công sở…"
                        value={outfitForm.style}
                        onChange={(e) => setOutfitForm({ ...outfitForm, style: e.target.value })}
                      />
                      <div className="outfit-preset-row">
                        {OUTFIT_STYLE_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={`outfit-preset-chip${outfitForm.style === preset ? " is-active" : ""}`}
                            onClick={() => setOutfitForm({ ...outfitForm, style: preset })}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="outfit-field">
                      <span>Dịp mặc</span>
                      <input
                        type="text"
                        maxLength={160}
                        placeholder="VD: Đi làm, Cuối tuần…"
                        value={outfitForm.occasion}
                        onChange={(e) => setOutfitForm({ ...outfitForm, occasion: e.target.value })}
                      />
                      <div className="outfit-preset-row">
                        {OUTFIT_OCCASION_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={`outfit-preset-chip${outfitForm.occasion === preset ? " is-active" : ""}`}
                            onClick={() => setOutfitForm({ ...outfitForm, occasion: preset })}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="outfit-field is-wide">
                      <span>Mô tả phong cách</span>
                      <textarea
                        rows={2}
                        placeholder="Mô tả ngắn gợi ý phối đồ, chất liệu hoặc điểm nhấn của set đồ…"
                        value={outfitForm.description}
                        onChange={(e) => setOutfitForm({ ...outfitForm, description: e.target.value })}
                      />
                    </label>

                    <label className="outfit-field">
                      <span>Ưu đãi tham khảo (nội bộ)</span>
                      <input
                        type="number"
                        min="0"
                        max={outfitForm.discount_type === "percent" ? 100 : undefined}
                        required
                        value={outfitForm.discount_value}
                        onChange={(e) => setOutfitForm({ ...outfitForm, discount_value: Number(e.target.value) })}
                      />
                    </label>

                    <label className="outfit-field">
                      <span>Loại ưu đãi</span>
                      <select
                        value={outfitForm.discount_type}
                        onChange={(e) => setOutfitForm({ ...outfitForm, discount_type: e.target.value as Outfit["discount_type"] })}
                      >
                        <option value="percent">Phần trăm (%)</option>
                        <option value="fixed">Số tiền (VNĐ)</option>
                      </select>
                    </label>
                  </div>

                  <div className="outfit-toggle-row">
                    <label>
                      <input
                        type="checkbox"
                        checked={outfitForm.is_active}
                        onChange={(e) => setOutfitForm({ ...outfitForm, is_active: e.target.checked })}
                      />
                      <span>Hiển thị bộ phối này trên cửa hàng</span>
                    </label>
                    <span className="admin-muted" style={{ fontSize: "12px" }}>
                      {outfitForm.is_active ? "Đang bật" : "Đang ẩn"}
                    </span>
                  </div>
                </div>

                {/* VISUAL PRODUCT PICKER CARD */}
                <div className="outfit-card">
                  <div className="outfit-card-head">
                    <div>
                      <h3>Chọn sản phẩm trong bộ phối</h3>
                      <p>Bấm trực tiếp vào sản phẩm để thêm hoặc gỡ khỏi set đồ ({selectedProducts.length} món đã chọn).</p>
                    </div>
                  </div>

                  {selectedProducts.length > 0 && (
                    <div className="outfit-selected-strip" aria-label="Sản phẩm đã chọn">
                      {selectedProducts.map((p) => {
                        const thumb = getProductThumb(p);
                        return (
                          <span key={p._id} className="outfit-selected-pill">
                            {thumb && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={thumb} alt="" />
                            )}
                            <span>{p.name}</span>
                            <button
                              type="button"
                              aria-label={`Bỏ ${p.name}`}
                              onClick={() => toggleProduct(p._id)}
                            >
                              ×
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <input
                    type="search"
                    className="outfit-picker-search"
                    placeholder="Tìm nhanh sản phẩm theo tên…"
                    value={outfitProductQuery}
                    onChange={(e) => setOutfitProductQuery(e.target.value)}
                  />

                  <div className="outfit-picker-grid">
                    {filteredProducts.length === 0 ? (
                      <p className="admin-muted" style={{ gridColumn: "1 / -1", textAlign: "center", padding: "18px 0" }}>
                        Không tìm thấy sản phẩm phù hợp.
                      </p>
                    ) : (
                      filteredProducts.map((p) => {
                        const checked = outfitForm.product_ids.includes(p._id);
                        const thumb = getProductThumb(p);
                        return (
                          <button
                            key={p._id}
                            type="button"
                            className={`outfit-picker-card${checked ? " is-selected" : ""}`}
                            onClick={() => toggleProduct(p._id)}
                            aria-pressed={checked}
                          >
                            <span className="outfit-picker-thumb">
                              {thumb ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={thumb} alt="" loading="lazy" />
                              ) : (
                                "Ảnh"
                              )}
                            </span>
                            <span className="outfit-picker-name">{p.name}</span>
                            {checked && <span className="outfit-picker-check" aria-hidden="true">✓</span>}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: MEDIA UPLOAD & PUBLISH */}
              <div className="outfit-builder-side">
                <div className="outfit-card">
                  <div className="outfit-card-head">
                    <div>
                      <h3>Ảnh đại diện Lookbook *</h3>
                      <p>Tỉ lệ dọc 3:4 hiển thị đẹp nhất trên trang Mix &amp; Match.</p>
                    </div>
                  </div>

                  <div className={`outfit-cover-preview${outfitForm.image ? " has-image" : ""}`}>
                    {outfitForm.image ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={resolveProductImage(outfitForm.image)} alt={outfitForm.title || "Ảnh đại diện Lookbook"} />
                        <button
                          type="button"
                          className="outfit-cover-remove"
                          title="Xóa ảnh đại diện"
                          aria-label="Xóa ảnh đại diện"
                          onClick={() => setOutfitForm({ ...outfitForm, image: "" })}
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <>
                        <strong style={{ color: "#334155", fontSize: "13.5px" }}>Chưa có ảnh đại diện</strong>
                        <span style={{ fontSize: "12px" }}>Tải ảnh JPG / PNG / WebP (tối đa 5 MB) hoặc dán URL bên dưới</span>
                      </>
                    )}
                  </div>

                  <label className="outfit-upload-btn">
                    <span>{uploadingMedia ? "Đang tải ảnh…" : "⬆ Tải ảnh đại diện từ máy"}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={busy || uploadingMedia}
                      onChange={(e) => {
                        void uploadOutfitImages(e.target.files, "cover");
                        e.target.value = "";
                      }}
                    />
                  </label>

                  <label className="outfit-field">
                    <span>Hoặc đường dẫn ảnh (URL)</span>
                    <input
                      type="text"
                      placeholder="https://... hoặc /uploads/..."
                      value={outfitForm.image}
                      onChange={(e) => setOutfitForm({ ...outfitForm, image: e.target.value })}
                    />
                  </label>
                </div>

                <div className="outfit-card">
                  <div className="outfit-card-head">
                    <div>
                      <h3>Ảnh phụ ({galleryItems.length})</h3>
                      <p>Thêm góc chụp cận hoặc góc nghiêng của bộ phối.</p>
                    </div>
                  </div>

                  {galleryItems.length > 0 && (
                    <div className="outfit-gallery-grid">
                      {galleryItems.map((url) => (
                        <div key={url} className="outfit-gallery-thumb">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={resolveProductImage(url)} alt="" />
                          <button
                            type="button"
                            title="Xóa ảnh phụ"
                            aria-label="Xóa ảnh phụ"
                            onClick={() => removeGalleryUrl(url)}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <label className="outfit-upload-btn">
                    <span>{uploadingMedia ? "Đang tải ảnh…" : "+ Tải thêm ảnh phụ (chọn nhiều ảnh)"}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      disabled={busy || uploadingMedia}
                      onChange={(e) => {
                        void uploadOutfitImages(e.target.files, "gallery");
                        e.target.value = "";
                      }}
                    />
                  </label>

                  <div className="outfit-url-inline">
                    <input
                      type="text"
                      placeholder="Hoặc dán URL ảnh phụ…"
                      value={galleryUrlInput}
                      onChange={(e) => setGalleryUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addGalleryUrl();
                        }
                      }}
                    />
                    <button type="button" onClick={addGalleryUrl}>Thêm</button>
                  </div>
                </div>

                <div className="outfit-card" style={{ padding: "16px 20px" }}>
                  <div className="admin-actions" style={{ justifyContent: "stretch" }}>
                    <button type="submit" className="admin-button" style={{ flex: 1 }} disabled={busy || uploadingMedia}>
                      {busy ? "Đang lưu..." : editingOutfitId ? "Lưu thay đổi" : "Tạo bộ phối"}
                    </button>
                    {editingOutfitId && (
                      <button
                        type="button"
                        className="admin-inline-button"
                        onClick={() => {
                          setEditingOutfitId(null);
                          setOutfitForm(blankOutfitForm);
                          setGalleryUrlInput("");
                        }}
                      >
                        Hủy
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </form>
            ) : (
              <p className="admin-muted" style={{ marginBottom: 14 }}>
                Chế độ xem — chỉ Quản trị viên mới được tạo hoặc chỉnh sửa bộ phối Lookbook.
              </p>
            )}

            <div className="admin-panel" style={{ marginTop: "20px" }}>
              <div className="admin-panel-heading">
                <div>
                  <h2>Danh sách các bộ phối Lookbook</h2>
                  <p>Hiển thị trực quan trên trang /outfit của khách hàng.</p>
                </div>
                <span>{outfits.length} bộ phối</span>
              </div>

              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Ảnh</th>
                      <th>Bộ phối &amp; Phong cách</th>
                      <th>Trạng thái</th>
                      <th style={{ textAlign: "center" }}>Ưu đãi</th>
                      <th>Sản phẩm thành phần</th>
                      <th style={{ textAlign: "right" }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outfits.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="admin-empty">
                          {loading ? "Đang tải outfits..." : "Chưa có bộ phối Lookbook nào."}
                        </td>
                      </tr>
                    ) : (
                      outfits.map((o) => (
                        <tr key={o._id}>
                          <td style={{ width: "70px" }}>
                            <Image
                              src={resolveProductImage(o.image)}
                              alt={o.title}
                              width={54}
                              height={72}
                              style={{ objectFit: "cover", borderRadius: "6px" }}
                              unoptimized
                            />
                          </td>
                          <td>
                            <strong>{o.title}</strong>
                            {(o.style || o.occasion) && (
                              <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "4px" }}>
                                {o.style && <span className="form-type-chip">{o.style}</span>}
                                {o.occasion && <span className="form-type-chip">{o.occasion}</span>}
                              </div>
                            )}
                            {o.description && (
                              <div className="admin-muted" style={{ fontSize: "12px", marginTop: "4px" }}>
                                {o.description}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={`admin-data-pill tone-${o.is_active ? "green" : "slate"}`}>
                              {o.is_active ? "Đang hiển thị" : "Đang ẩn"}
                            </span>
                          </td>
                          <td style={{ textAlign: "center" }}>
                            <span className="badge-highlight">-{o.discount_value.toLocaleString("vi-VN")}{o.discount_type === "percent" ? "%" : " ₫"}</span>
                          </td>
                          <td>
                            {o.items.map((it, idx) => (
                              <div key={idx} style={{ fontSize: "12px" }}>
                                • {it.product_id?.name ?? "Sản phẩm"}
                              </div>
                            ))}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            {isAdmin ? (
                              <div className="admin-actions" style={{ justifyContent: "flex-end" }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingOutfitId(o._id);
                                    setOutfitForm({
                                      title: o.title,
                                      image: o.image,
                                      description: o.description ?? "",
                                      style: o.style ?? "",
                                      occasion: o.occasion ?? "",
                                      galleryText: o.gallery?.join("\n") ?? "",
                                      discount_type: o.discount_type,
                                      discount_value: o.discount_value,
                                      is_active: o.is_active,
                                      product_ids: o.items
                                        .map((it) => it.product_id?._id)
                                        .filter(Boolean) as string[],
                                    });
                                    window.scrollTo({ top: 0, behavior: "smooth" });
                                  }}
                                >
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  className="danger-btn"
                                  onClick={() => void handleDeleteOutfit(o._id)}
                                >
                                  Xóa
                                </button>
                              </div>
                            ) : (
                              <span className="admin-muted" style={{ fontSize: 12 }}>Chỉ xem</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        );
      })()}

      {/* 2. SIZE RECOMMENDATION RULES TAB */}
      {activeSubTab === "size" && (
        <>
          {isAdmin ? (
          <div className="admin-panel size-rule-panel">
            <div className="size-rule-head">
              <div>
                <h2>{editingSizeId ? "Cập nhật quy tắc tư vấn size" : "Thêm quy tắc tư vấn size"}</h2>
                <p className="admin-muted">
                  Thiết lập khoảng số đo cơ thể hoặc bảng số đo thành phẩm. Chỉ hiển thị các danh mục đang mở bán; quy tắc riêng của sản phẩm sẽ được ưu tiên.
                </p>
              </div>
              <div className="size-scope-switch" role="tablist" aria-label="Phạm vi áp dụng">
                <button
                  type="button"
                  disabled={Boolean(editingSizeId)}
                  className={sizeScope === "category" ? "is-active" : ""}
                  onClick={() => setSizeScope("category")}
                >
                  Theo danh mục
                </button>
                <button
                  type="button"
                  disabled={Boolean(editingSizeId)}
                  className={sizeScope === "product" ? "is-active" : ""}
                  onClick={() => setSizeScope("product")}
                >
                  Sản phẩm riêng
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveSizeRule} className="size-rule-form">
              <div className="size-rule-top-grid">
                {sizeScope === "product" ? (
                  <label className="size-field">
                    <span>Sản phẩm áp dụng *</span>
                    <select required value={sizeForm.product_id} onChange={(event) => setSizeForm({ ...sizeForm, product_id: event.target.value })}>
                      <option value="">Chọn sản phẩm</option>
                      {products.map((product) => <option key={product._id} value={product._id}>{product.name}</option>)}
                    </select>
                  </label>
                ) : (
                  <>
                    <label className="size-field">
                      <span>Danh mục áp dụng (đang hiển thị) *</span>
                      <select
                        required
                        value={sizeForm.category_id}
                        onChange={(e) => setSizeForm({ ...sizeForm, category_id: e.target.value })}
                      >
                        {categories.length === 0 && <option value="">Chưa có danh mục hiển thị</option>}
                        {categories.map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="size-field">
                      <span>Đối tượng (Nam / Nữ)</span>
                      <select
                        value={sizeForm.gender ?? ""}
                        onChange={(e) => setSizeForm({ ...sizeForm, gender: e.target.value as SizeGender })}
                      >
                        <option value="">Dùng chung (mọi đối tượng)</option>
                        {sizeGenders.filter((g) => g !== "").map((g) => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </select>
                    </label>
                  </>
                )}

                <label className="size-field">
                  <span>Form dáng (Fit Type)</span>
                  <select
                    value={sizeForm.fit_type}
                    onChange={(e) =>
                      setSizeForm({ ...sizeForm, fit_type: e.target.value as SizeRule["fit_type"] })
                    }
                  >
                    <option value="Regular">Vừa vặn tiêu chuẩn (Regular)</option>
                    <option value="Slim">Ôm dáng gọn gàng (Slim)</option>
                    <option value="Oversize">Rộng rãi thoải mái (Oversize)</option>
                  </select>
                </label>

                <div className="size-field">
                  <label htmlFor="size-rule-input">
                    <span>
                      {sizeScope === "category" && sizeForm.gender === "Trẻ em"
                        ? "Độ tuổi (Trẻ em) *"
                        : sizeScope === "category" && sizeForm.gender === "Em bé"
                          ? "Tháng tuổi (Em bé) *"
                          : "Kích cỡ (Size) *"}
                    </span>
                  </label>
                  <input
                    id="size-rule-input"
                    required
                    maxLength={32}
                    placeholder={
                      sizeScope === "category" && sizeForm.gender === "Trẻ em"
                        ? "VD: 4-5Y(110), 6-7Y(120)…"
                        : sizeScope === "category" && sizeForm.gender === "Em bé"
                          ? "VD: 6-12 Tháng (70), 12-18 Tháng (80)…"
                          : "VD: S, M, L, XL…"
                    }
                    value={sizeForm.size}
                    onChange={(event) => setSizeForm({ ...sizeForm, size: event.target.value })}
                  />
                  <div className="size-presets">
                    {sizePresetsForGender(sizeScope === "category" ? sizeForm.gender : undefined).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={sizeForm.size.toUpperCase() === preset.toUpperCase() ? "is-active" : ""}
                        onClick={() => setSizeForm({ ...sizeForm, size: preset })}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="size-measure-card">
                <div className="size-measure-card-head">
                  <div className="size-chart-tabs" role="tablist" aria-label="Loại số đo cấu hình">
                    <button
                      type="button"
                      className={sizeInputTab === "garment" ? "is-active" : ""}
                      onClick={() => setSizeInputTab("garment")}
                    >
                      Kích cỡ sản phẩm (cm)
                    </button>
                    <button
                      type="button"
                      className={sizeInputTab === "body" ? "is-active" : ""}
                      onClick={() => setSizeInputTab("body")}
                    >
                      Số đo cơ thể
                    </button>
                  </div>
                  <span>
                    {sizeInputTab === "garment"
                      ? "Nhập thông số thành phẩm thực tế (Rộng eo đo êm, Rộng hông, Bắp đùi, Đáy quần…)"
                      : "Nhập khoảng vòng eo tối thiểu – tối đa theo từng kích cỡ (VD: 66 – 72 cm)"}
                  </span>
                </div>

                {sizeInputTab === "garment" ? (
                  <div className="size-garment-grid">
                    {garmentKeys.map((key) => (
                      <label key={key} className="size-field">
                        <span>{garmentMeasurements[key]}</span>
                        <input
                          type="number"
                          min="0.01"
                          max="300"
                          step="any"
                          placeholder="cm"
                          value={sizeForm.garment?.[key] ?? ""}
                          onChange={(event) => setSizeForm({
                            ...sizeForm,
                            garment: {
                              ...sizeForm.garment,
                              [key]: event.target.value ? Number(event.target.value) : undefined,
                            },
                          })}
                        />
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="size-range-grid">
                    {(() => {
                      const spec = measurements.waist;
                      return (
                        <div className="size-range-item">
                          <span className="size-range-label">
                            {spec.label} <small>({spec.unit})</small>
                          </span>
                          <div className="size-range-inputs">
                            <input
                              type="number"
                              aria-label={`${spec.label} tối thiểu (${spec.unit})`}
                              placeholder="Tối thiểu (VD: 66)"
                              min={spec.min}
                              max={spec.max}
                              step="any"
                              value={sizeForm.min_waist ?? ""}
                              onChange={(event) => setSizeForm({ ...sizeForm, min_waist: event.target.value ? Number(event.target.value) : undefined })}
                            />
                            <span className="size-range-sep" aria-hidden="true">–</span>
                            <input
                              type="number"
                              aria-label={`${spec.label} tối đa (${spec.unit})`}
                              placeholder="Tối đa (VD: 72)"
                              min={spec.min}
                              max={spec.max}
                              step="any"
                              value={sizeForm.max_waist ?? ""}
                              onChange={(event) => setSizeForm({ ...sizeForm, max_waist: event.target.value ? Number(event.target.value) : undefined })}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              <div className="admin-actions">
                <button type="submit" className="admin-button" disabled={busy}>
                  {busy ? "Đang lưu..." : editingSizeId ? "Lưu quy tắc" : "Thêm quy tắc tư vấn"}
                </button>
                {editingSizeId && (
                  <button type="button" className="admin-inline-button" disabled={busy} onClick={resetSizeForm}>
                    Hủy chỉnh sửa
                  </button>
                )}
              </div>
            </form>
          </div>
          ) : (
            <p className="admin-muted" style={{ marginBottom: 14 }}>
              Chế độ xem — chỉ Quản trị viên mới được chỉnh sửa bảng quy tắc tư vấn size.
            </p>
          )}

          <div className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Bảng quy tắc size đang cấu hình</h2>
                <p>Xem nhanh bảng thông số theo Kích cỡ sản phẩm hoặc Số đo cơ thể ({sizeRules.length} quy tắc).</p>
              </div>
              <div className="size-table-head-controls">
                <select
                  aria-label="Lọc theo đối tượng"
                  value={sizeGenderFilter}
                  onChange={(e) => setSizeGenderFilter(e.target.value as "ALL" | SizeGender)}
                  style={{ height: 34, borderRadius: 8, border: "1px solid #d1d5db", padding: "0 10px", fontSize: 13, background: "#fff" }}
                >
                  <option value="ALL">Tất cả đối tượng</option>
                  {sizeGenders.map((g) => (
                    <option key={g || "shared"} value={g}>{sizeGenderLabel(g)}</option>
                  ))}
                </select>
                <div className="size-chart-tabs" role="tablist" aria-label="Chế độ xem bảng size">
                  <button
                    type="button"
                    className={sizeTableTab === "garment" ? "is-active" : ""}
                    onClick={() => setSizeTableTab("garment")}
                  >
                    Kích cỡ sản phẩm
                  </button>
                  <button
                    type="button"
                    className={sizeTableTab === "body" ? "is-active" : ""}
                    onClick={() => setSizeTableTab("body")}
                  >
                    Số đo cơ thể
                  </button>
                </div>
                <div className="size-unit-toggle" role="radiogroup" aria-label="Đơn vị đo">
                  <label>
                    <input type="radio" name="admin-size-unit" checked={sizeUnit === "cm"} onChange={() => setSizeUnit("cm")} />
                    <span>cm</span>
                  </label>
                  <label>
                    <input type="radio" name="admin-size-unit" checked={sizeUnit === "inch"} onChange={() => setSizeUnit("inch")} />
                    <span>Inch</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="admin-table-wrap">
              {(() => {
                const fmtLen = (val?: number) => {
                  if (val === undefined) return "—";
                  const num = sizeUnit === "inch" ? Math.round((val / 2.54) * 10) / 10 : val;
                  return String(num);
                };
                const fmtRange = (min?: number, max?: number, isWeight = false) => {
                  if (min === undefined || max === undefined) return "—";
                  if (isWeight) return `${min} – ${max} kg`;
                  return `${fmtLen(min)} – ${fmtLen(max)}`;
                };
                const visibleSizeRules = sizeGenderFilter === "ALL"
                  ? sizeRules
                  : sizeRules.filter((r) => r.scope !== "product" && (r.gender ?? "") === sizeGenderFilter);
                const activeGarmentCols = garmentKeys.filter((k) =>
                  visibleSizeRules.some((r) => r.garment?.[k] !== undefined),
                );
                const garmentCols = activeGarmentCols.length > 0 ? activeGarmentCols : (["waist", "hip", "thigh", "rise", "inseam"] as const);

                return (
                  <table className="admin-table">
                    <thead>
                      {sizeTableTab === "garment" ? (
                        <tr>
                          <th>Áp dụng cho</th>
                          <th>Đối tượng</th>
                          <th style={{ textAlign: "center" }}>Kích thước</th>
                          {garmentCols.map((k) => (
                            <th key={k}>{garmentMeasurements[k]} ({sizeUnit})</th>
                          ))}
                          <th style={{ textAlign: "right" }}>Thao tác</th>
                        </tr>
                      ) : (
                        <tr>
                          <th>Áp dụng cho</th>
                          <th>Đối tượng</th>
                          <th style={{ textAlign: "center" }}>Kích thước</th>
                          <th>Vòng eo ({sizeUnit})</th>
                          <th>Form dáng</th>
                          <th style={{ textAlign: "right" }}>Thao tác</th>
                        </tr>
                      )}
                    </thead>
                    <tbody>
                      {visibleSizeRules.length === 0 ? (
                        <tr>
                          <td colSpan={sizeTableTab === "garment" ? garmentCols.length + 4 : 6} className="admin-empty">
                            Chưa có quy tắc size nào phù hợp bộ lọc. Hãy thêm quy tắc để kích hoạt gợi ý thông minh.
                          </td>
                        </tr>
                      ) : (
                        visibleSizeRules.map((r) => (
                          <tr key={r._id}>
                            <td>
                              <strong>{r.product_id?.name ?? r.category_id?.name ?? "Đã xóa khỏi danh mục"}</strong>
                            </td>
                            <td>
                              <span className="form-type-chip">
                                {r.scope === "product" ? "Sản phẩm riêng" : sizeGenderLabel(r.gender)}
                              </span>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <span className="spec-chip">{r.size}</span>
                            </td>
                            {sizeTableTab === "garment" ? (
                              garmentCols.map((k) => <td key={k}>{fmtLen(r.garment?.[k])}</td>)
                            ) : (
                              <>
                                <td>{fmtRange(r.min_waist, r.max_waist)}</td>
                                <td><span className="form-type-chip">{r.fit_type}</span></td>
                              </>
                            )}
                            <td style={{ textAlign: "right" }}>
                              {isAdmin ? (
                                <div className="admin-actions" style={{ justifyContent: "flex-end" }}>
                                  <button type="button" disabled={busy} onClick={() => {
                                    const { category_id, product_id, scope, _id, ...rule } = r;
                                    setEditingSizeId(_id);
                                    setSizeScope(scope === "product" ? "product" : "category");
                                    setSizeForm({
                                      ...rule,
                                      gender: rule.gender ?? "",
                                      category_id: category_id?._id ?? "",
                                      product_id: product_id?._id ?? "",
                                    });
                                  }}>Sửa</button>
                                  <button
                                    type="button"
                                    className="danger-btn"
                                    disabled={busy}
                                    onClick={() => void handleDeleteSizeRule(r._id)}
                                  >
                                    Xóa
                                  </button>
                                </div>
                              ) : (
                                <span className="admin-muted" style={{ fontSize: 12 }}>Chỉ xem</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
