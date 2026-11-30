import { API_BASE_URL, readApiResponse } from "./api";

export const measurements = {
  height: { label: "Chiều cao", unit: "cm", min: 45, max: 250 },
  weight: { label: "Cân nặng", unit: "kg", min: 3, max: 300 },
  chest: { label: "Vòng ngực", unit: "cm", min: 20, max: 250 },
  waist: { label: "Vòng eo", unit: "cm", min: 20, max: 250 },
  hip: { label: "Vòng hông", unit: "cm", min: 20, max: 250 },
} as const;

export const garmentMeasurements = {
  waist: "Rộng eo (đo êm)",
  hip: "Rộng hông",
  thigh: "Bắp đùi",
  rise: "Chiều dài đáy quần",
  inseam: "Dài ống trong",
  length: "Dài trang phục",
  shoulder: "Rộng vai",
  width: "Rộng thân",
  sleeve: "Dài tay",
} as const;

export const fits = {
  Slim: { name: "Slim Fit", label: "Ôm vừa" },
  Regular: { name: "Regular Fit", label: "Vừa vặn" },
  Oversize: { name: "Relaxed Fit", label: "Rộng thoải mái" },
} as const;

export const sizeGenders = ["", "Nam", "Nữ", "Trẻ em", "Em bé", "Unisex"] as const;
export type SizeGender = typeof sizeGenders[number];

export const ADULT_SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;
export const KIDS_AGE_SIZES = [
  "3-4Y(100)",
  "4-5Y(110)",
  "6-7Y(120)",
  "8-9Y(130)",
  "10-11Y(140)",
  "12-13Y(150)",
  "14Y(160)",
] as const;
export const BABY_MONTH_SIZES = [
  "0-3 Tháng (50)",
  "3-6 Tháng (60)",
  "6-12 Tháng (70)",
  "12-18 Tháng (80)",
  "18-24 Tháng (90)",
  "2-3 Tuổi (100)",
] as const;

export function sizePresetsForGender(gender?: string): readonly string[] {
  if (gender === "Trẻ em") return KIDS_AGE_SIZES;
  if (gender === "Em bé") return BABY_MONTH_SIZES;
  return ADULT_SIZES;
}

export function sizeGenderLabel(gender?: string) {
  return gender ? gender : "Dùng chung";
}

export type Measurement = keyof typeof measurements;
export type GarmentMeasurement = keyof typeof garmentMeasurements;
export type Fit = keyof typeof fits;
export type SizeRow = Partial<Record<`min_${Measurement}` | `max_${Measurement}`, number>> & {
  size: string;
  fit_type: Fit;
  gender?: SizeGender;
  garment?: Partial<Record<GarmentMeasurement, number>>;
};
export type Chart = {
  name?: string;
  categoryName?: string;
  gender?: SizeGender;
  availableGenders?: SizeGender[];
  source: "product" | "category" | "unavailable";
  rows: SizeRow[];
};
export type SizeResult = Chart & { sizes: string[]; match?: SizeRow; productIds: string[] };
export type SizeScope = { categoryId?: string; productId?: string; gender?: SizeGender };

export function scopeQuery({ categoryId, productId, gender }: SizeScope) {
  if (productId) return new URLSearchParams({ productId });
  if (categoryId) {
    const params: Record<string, string> = { categoryId };
    if (gender) params.gender = gender;
    return new URLSearchParams(params);
  }
  return new URLSearchParams();
}

export function sizeGuideHref(scope: SizeScope) {
  const query = scopeQuery(scope).toString();
  return query ? `/tu-van-size?${query}` : "/tu-van-size";
}

export function getSizeChart(scope: SizeScope, signal?: AbortSignal) {
  return fetch(`${API_BASE_URL}/catalog/size-chart?${scopeQuery(scope)}`, { cache: "no-store", signal })
    .then(readApiResponse<Chart>);
}

export async function findSize(scope: SizeScope, fit: Fit, values: Partial<Record<Measurement, number>>, signal?: AbortSignal) {
  const response = await fetch(`${API_BASE_URL}/catalog/size-recommendations`, {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
    body: JSON.stringify({ ...Object.fromEntries(scopeQuery(scope)), fit, ...values }), signal,
  });
  if (!response.ok) await readApiResponse(response);
  const payload = await response.json() as { data: string[]; recommendation: Omit<SizeResult, "sizes"> };
  return { ...payload.recommendation, sizes: payload.data };
}

export const bodyKeys = Object.keys(measurements) as Measurement[];
export const garmentKeys = Object.keys(garmentMeasurements) as GarmentMeasurement[];

export function sizeRange(row: SizeRow, key: Measurement): [number, number] | undefined {
  const low = row[`min_${key}`];
  const high = row[`max_${key}`];
  if (typeof low === "number" && typeof high === "number" && low > 0 && high > low) return [low, high];
}

export function fieldsForFit(rows: SizeRow[], fit: Fit) {
  const eligible = rows.filter((row) => row.fit_type === fit && bodyKeys.some((key) => sizeRange(row, key)));
  return bodyKeys.filter((key) => eligible.some((row) => sizeRange(row, key))).map((key) => ({
    key, required: (key === "height" || key === "weight") && eligible.every((row) => sizeRange(row, key)),
  }));
}
