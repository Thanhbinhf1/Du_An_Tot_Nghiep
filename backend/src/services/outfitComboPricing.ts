import type { ClientSession } from "mongoose";
import Outfit from "../models/outfitModel.js";
import OutfitDetail from "../models/outfitDetailModel.js";
import Product from "../models/productModel.js";

export type ComboPricingLine = {
  product_id: string;
  quantity: number;
  unit_price: number;
};

export type AppliedOutfitCombo = {
  outfit_id: string;
  title: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  sets_count: number;
  discount_amount: number;
};

export type OutfitUpsellHint = {
  outfit_id: string;
  title: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  missing_product_ids: string[];
  missing_product_names: string[];
};

export type OutfitComboEvaluation = {
  combo_discount_amount: number;
  applied_combos: AppliedOutfitCombo[];
  upsell_hints: OutfitUpsellHint[];
};

type OutfitCandidate = {
  outfit_id: string;
  title: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  product_ids: string[];
};

export async function evaluateOutfitCombos(
  lines: ComboPricingLine[],
  options?: { session?: ClientSession | undefined; includeUpsell?: boolean },
): Promise<OutfitComboEvaluation> {
  if (!lines.length) {
    return { combo_discount_amount: 0, applied_combos: [], upsell_hints: [] };
  }

  const session = options?.session ?? null;

  // Build available unit price pools per product_id (sorted descending so each set is deterministic)
  const pricePools = new Map<string, number[]>();
  for (const line of lines) {
    if (!line.product_id || !Number.isSafeInteger(line.quantity) || line.quantity < 1) continue;
    const pool = pricePools.get(line.product_id) ?? [];
    for (let i = 0; i < line.quantity; i += 1) {
      pool.push(line.unit_price);
    }
    pricePools.set(line.product_id, pool);
  }

  const cartProductIds = [...pricePools.keys()];
  if (!cartProductIds.length) {
    return { combo_discount_amount: 0, applied_combos: [], upsell_hints: [] };
  }

  // Only consider active outfits with positive discount that touch at least one product in the cart
  const matchingLinks = await OutfitDetail.find({ product_id: { $in: cartProductIds } })
    .select("outfit_id")
    .session(session)
    .lean();
  const candidateOutfitIds = [...new Set(matchingLinks.map((row) => String(row.outfit_id)))];
  if (!candidateOutfitIds.length) {
    return { combo_discount_amount: 0, applied_combos: [], upsell_hints: [] };
  }

  const [outfits, allDetails] = await Promise.all([
    Outfit.find({ _id: { $in: candidateOutfitIds }, is_active: true, discount_value: { $gt: 0 } })
      .select("title discount_type discount_value")
      .session(session)
      .lean(),
    OutfitDetail.find({ outfit_id: { $in: candidateOutfitIds } })
      .sort({ display_order: 1 })
      .select("outfit_id product_id")
      .session(session)
      .lean(),
  ]);

  const detailsByOutfit = new Map<string, string[]>();
  for (const row of allDetails) {
    const key = String(row.outfit_id);
    const list = detailsByOutfit.get(key) ?? [];
    const pid = String(row.product_id);
    if (!list.includes(pid)) list.push(pid);
    detailsByOutfit.set(key, list);
  }

  const candidates: OutfitCandidate[] = outfits
    .map((o) => ({
      outfit_id: String(o._id),
      title: o.title,
      discount_type: o.discount_type,
      discount_value: o.discount_value,
      product_ids: detailsByOutfit.get(String(o._id)) ?? [],
    }))
    .filter((o) => o.product_ids.length >= 2);

  if (!candidates.length) {
    return { combo_discount_amount: 0, applied_combos: [], upsell_hints: [] };
  }

  // Helper to estimate single-set discount for greedy best-value ordering
  const estimateSetDiscount = (candidate: OutfitCandidate) => {
    if (!candidate.product_ids.every((pid) => (pricePools.get(pid)?.length ?? 0) > 0)) return 0;
    const bundleSubtotal = candidate.product_ids.reduce((sum, pid) => sum + (pricePools.get(pid)?.[0] ?? 0), 0);
    if (candidate.discount_type === "percent") {
      return Math.round((bundleSubtotal * Math.min(100, candidate.discount_value)) / 100);
    }
    return Math.min(bundleSubtotal, Math.round(candidate.discount_value));
  };

  // Sort pools descending so greedy consumption is deterministic
  for (const pool of pricePools.values()) {
    pool.sort((a, b) => b - a);
  }

  const ordered = [...candidates].sort(
    (a, b) => estimateSetDiscount(b) - estimateSetDiscount(a) || a.outfit_id.localeCompare(b.outfit_id),
  );

  const appliedMap = new Map<string, AppliedOutfitCombo>();
  let totalComboDiscount = 0;

  for (const candidate of ordered) {
    while (candidate.product_ids.every((pid) => (pricePools.get(pid)?.length ?? 0) > 0)) {
      let bundleSubtotal = 0;
      for (const pid of candidate.product_ids) {
        bundleSubtotal += pricePools.get(pid)!.shift()!;
      }
      const setDiscount = candidate.discount_type === "percent"
        ? Math.round((bundleSubtotal * Math.min(100, candidate.discount_value)) / 100)
        : Math.min(bundleSubtotal, Math.round(candidate.discount_value));

      if (setDiscount <= 0) break;

      totalComboDiscount += setDiscount;
      const existing = appliedMap.get(candidate.outfit_id);
      if (existing) {
        existing.sets_count += 1;
        existing.discount_amount += setDiscount;
      } else {
        appliedMap.set(candidate.outfit_id, {
          outfit_id: candidate.outfit_id,
          title: candidate.title,
          discount_type: candidate.discount_type,
          discount_value: candidate.discount_value,
          sets_count: 1,
          discount_amount: setDiscount,
        });
      }
    }
  }

  // Build up to 2 upsell hints for nearly-complete outfits (missing 1-2 items)
  const upsell_hints: OutfitUpsellHint[] = [];
  if (options?.includeUpsell) {
    const partial = candidates
      .map((candidate) => {
        const missing = candidate.product_ids.filter((pid) => (pricePools.get(pid)?.length ?? 0) === 0);
        const owned = candidate.product_ids.length - missing.length;
        return { candidate, missing, owned };
      })
      .filter(({ missing, owned }) => owned >= 1 && missing.length >= 1 && missing.length <= 2)
      .sort((a, b) => a.missing.length - b.missing.length || b.candidate.discount_value - a.candidate.discount_value)
      .slice(0, 2);

    if (partial.length) {
      const missingIds = [...new Set(partial.flatMap((entry) => entry.missing))];
      const missingProducts = await Product.find({ _id: { $in: missingIds }, status: true })
        .select("name")
        .session(session)
        .lean();
      const nameById = new Map(missingProducts.map((p) => [String(p._id), p.name]));

      for (const { candidate, missing } of partial) {
        if (missing.every((pid) => nameById.has(pid))) {
          upsell_hints.push({
            outfit_id: candidate.outfit_id,
            title: candidate.title,
            discount_type: candidate.discount_type,
            discount_value: candidate.discount_value,
            missing_product_ids: missing,
            missing_product_names: missing.map((pid) => nameById.get(pid)!),
          });
        }
      }
    }
  }

  return {
    combo_discount_amount: totalComboDiscount,
    applied_combos: [...appliedMap.values()],
    upsell_hints,
  };
}

