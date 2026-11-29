"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL, mapApiProduct, readApiEnvelope, type ApiProduct } from "@/lib/api";
import type { Product } from "@/types/product";

export function useCatalogProducts(keyword = "") {
  const [result, setResult] = useState<{ keyword: string; products: Product[]; error: string }>();

  useEffect(() => {
    const controller = new AbortController();

    async function loadProducts() {
      const products: Product[] = [];
      let page = 1;
      let totalPages: number;
      do {
        const params = new URLSearchParams({ view: "storefront", limit: "100", page: String(page), keyword });
        const response = await fetch(`${API_BASE_URL}/products?${params}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const { data: items, pagination } = await readApiEnvelope<ApiProduct[]>(response);
        products.push(...items.map(mapApiProduct));
        totalPages = pagination?.totalPages ?? 1;
        page += 1;
      } while (page <= totalPages);
      if (!controller.signal.aborted) setResult({ keyword, products, error: "" });
    }

    const timer = window.setTimeout(() => void loadProducts().catch((cause: unknown) => {
      if (!controller.signal.aborted) {
        setResult({ keyword, products: [], error: cause instanceof Error ? cause.message : "Không thể tải sản phẩm." });
      }
    }), keyword ? 200 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [keyword]);

  const current = result?.keyword === keyword ? result : undefined;
  return { products: current?.products ?? [], error: current?.error ?? "", loading: !current };
}
