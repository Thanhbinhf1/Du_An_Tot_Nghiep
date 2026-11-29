import mongoose, { Schema, Types, type SchemaDefinition } from "mongoose";

export const fitTypes = ["Slim", "Regular", "Oversize"] as const;
export const sizeGenders = ["", "Nam", "Nữ", "Trẻ em", "Em bé", "Unisex"] as const;
export const bodyFields = ["height", "weight", "chest", "waist", "hip"] as const;
export const garmentFields = ["waist", "hip", "thigh", "rise", "inseam", "length", "shoulder", "width", "sleeve"] as const;

export type FitType = typeof fitTypes[number];
export type SizeGender = typeof sizeGenders[number];
export type BodyField = typeof bodyFields[number];
export type GarmentField = typeof garmentFields[number];
type BodyRanges = Partial<Record<`min_${BodyField}` | `max_${BodyField}`, number>>;
export type SizeChartRow = BodyRanges & {
  size: string;
  fit_type: FitType;
  gender?: SizeGender;
  garment?: Partial<Record<GarmentField, number>>;
};

const positiveNumber = () => ({ type: Number, min: Number.MIN_VALUE });
const garmentSchema = new Schema<NonNullable<SizeChartRow["garment"]>>({
  waist: positiveNumber(),
  hip: positiveNumber(),
  thigh: positiveNumber(),
  rise: positiveNumber(),
  inseam: positiveNumber(),
  length: positiveNumber(),
  shoulder: positiveNumber(),
  width: positiveNumber(),
  sleeve: positiveNumber(),
}, { _id: false });

const chartFields: SchemaDefinition<SizeChartRow> = {
  size: { type: String, required: true, trim: true, uppercase: true },
  fit_type: { type: String, enum: [...fitTypes], default: "Regular" },
  min_height: positiveNumber(),
  max_height: positiveNumber(),
  min_weight: positiveNumber(),
  max_weight: positiveNumber(),
  min_chest: positiveNumber(),
  max_chest: positiveNumber(),
  min_waist: positiveNumber(),
  max_waist: positiveNumber(),
  min_hip: positiveNumber(),
  max_hip: positiveNumber(),
  garment: garmentSchema,
};

type CategoryChart = SizeChartRow & { category_id: Types.ObjectId; gender: SizeGender };
type ProductChart = SizeChartRow & { product_id: Types.ObjectId };

const categorySchema = new Schema<CategoryChart>({
  ...chartFields,
  category_id: { type: Schema.Types.ObjectId, ref: "Category", required: true },
  gender: { type: String, enum: [...sizeGenders], default: "" },
});
categorySchema.index({ category_id: 1, gender: 1, size: 1, fit_type: 1 }, { unique: true });

const productSchema = new Schema<ProductChart>({
  ...chartFields,
  product_id: { type: Schema.Types.ObjectId, ref: "Product", required: true },
});
productSchema.index({ product_id: 1, size: 1, fit_type: 1 }, { unique: true });

export const ProductSizeChart = mongoose.model<ProductChart>("ProductSizeChart", productSchema);
const SizeRecommendation = mongoose.model<CategoryChart>("SizeRecommendation", categorySchema);

let indexMigrationPromise: Promise<void> | null = null;
export function ensureSizeRecommendationIndexes(): Promise<void> {
  if (indexMigrationPromise) return indexMigrationPromise;
  indexMigrationPromise = (async () => {
    try {
      const indexes = await SizeRecommendation.collection.indexes();
      if (indexes.some((idx) => idx.name === "category_id_1_size_1_fit_type_1")) {
        await SizeRecommendation.collection.dropIndex("category_id_1_size_1_fit_type_1");
      }
      await SizeRecommendation.collection.createIndex(
        { category_id: 1, gender: 1, size: 1, fit_type: 1 },
        { unique: true, name: "category_id_1_gender_1_size_1_fit_type_1" },
      );
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code;
      if (code === 26) {
        // Collection does not exist yet; createIndex will initialize it cleanly.
        await SizeRecommendation.collection.createIndex(
          { category_id: 1, gender: 1, size: 1, fit_type: 1 },
          { unique: true, name: "category_id_1_gender_1_size_1_fit_type_1" },
        );
      } else {
        indexMigrationPromise = null;
        throw err;
      }
    }
  })();
  return indexMigrationPromise;
}

export default SizeRecommendation;
