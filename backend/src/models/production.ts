import mongoose, { Schema } from 'mongoose';
import { randomUUID } from 'node:crypto';

const ingredientSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  stockItemId: { type: String, ref: 'Ingredient', required: true },
  quantity: { type: Number, required: true, min: 0.0001 },
  unit: { type: String, enum: ['g', 'kg', 'ml', 'l', 'piece'], required: true },
}, { _id: true });

const recipeSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  organizationId: { type: String, ref: 'Organization', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, default: '', maxlength: 500 },
  instructions: { type: [String], default: [] },
  allergens: { type: [String], default: [] },
  yieldPortions: { type: Number, required: true, min: 1, max: 1000 },
  prepMinutes: { type: Number, required: true, min: 1, max: 1440 },
  sellingPriceTnd: { type: Number, required: true, min: 0 },
  otherCostPerPortionTnd: { type: Number, min: 0, default: null },
  ingredients: { type: [ingredientSchema], required: true },
  menuEnabled: { type: Boolean, default: false, index: true },
  approvalStatus: { type: String, enum: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'], default: 'APPROVED', index: true },
  approvalRequestedByMembershipId: { type: String, default: null },
  approvalSubmittedAt: { type: Date, default: null },
  approvalReviewedByMembershipId: { type: String, default: null },
  approvalReviewedAt: { type: Date, default: null },
  approvalNote: { type: String, default: null, maxlength: 500 },
  menuDescription: { type: String, default: '', maxlength: 300 },
  imageUrl: { type: String, default: null, maxlength: 1000 },
  model3dStatus: { type: String, enum: ['NOT_REQUESTED', 'GENERATING', 'READY', 'FAILED'], default: 'NOT_REQUESTED' },
  model3dProgress: { type: Number, default: 0, min: 0, max: 100 },
  model3dError: { type: String, default: null, maxlength: 500 },
  model3dUrl: { type: String, default: null, maxlength: 1000 },
  model3dTaskId: { type: String, default: null, maxlength: 120 },
  extras: { type: [{ _id: { type: String, default: () => randomUUID() }, label: { type: String, required: true, maxlength: 80 }, priceTnd: { type: Number, required: true, min: 0 } }], default: [] },
  removals: { type: [String], default: [] },
  archivedAt: { type: Date, default: null, index: true },
  version: { type: Number, default: 1 },
}, { timestamps: true, collection: 'recipes' });
recipeSchema.index({ organizationId: 1, name: 1 }, { unique: true, partialFilterExpression: { archivedAt: null }, name: 'uq_recipes_org_name_active' });
recipeSchema.index({ organizationId: 1, menuEnabled: 1, archivedAt: 1 }, { name: 'idx_recipes_menu' });

const stockItemSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  organizationId: { type: String, ref: 'Organization', required: true, index: true },
  supplierProductId: { type: String, ref: 'SupplierProduct', default: null },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  baseUnit: { type: String, enum: ['g', 'ml', 'piece'], required: true },
  quantityOnHand: { type: Number, required: true, min: 0, default: 0 },
  unitCostTnd: { type: Number, required: true, min: 0, default: 0 },
  reorderLevel: { type: Number, min: 0, default: 0 },
  active: { type: Boolean, default: true },
  version: { type: Number, default: 1 },
}, { timestamps: true, collection: 'stock_items' });
stockItemSchema.index({ organizationId: 1, name: 1 }, { unique: true, name: 'uq_stock_items_org_name' });
stockItemSchema.index({ organizationId: 1, supplierProductId: 1 }, { unique: true, partialFilterExpression: { supplierProductId: { $type: 'string' } }, name: 'uq_stock_items_supplier_product' });
stockItemSchema.index({ organizationId: 1, active: 1, name: 1 }, { name: 'idx_stock_items_org_active' });

const movementSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  organizationId: { type: String, ref: 'Organization', required: true, index: true },
  stockItemId: { type: String, ref: 'StockItem', required: true, index: true },
  kind: { type: String, enum: ['OPENING', 'ADJUSTMENT', 'PRODUCTION', 'PURCHASE_RECEIPT'], required: true },
  quantityDelta: { type: Number, required: true },
  unitCostTnd: { type: Number, required: true, min: 0 },
  sourceId: { type: String, required: true, maxlength: 120 },
  note: { type: String, default: null, maxlength: 500 },
  createdByMembershipId: { type: String, required: true },
  occurredAt: { type: Date, default: Date.now },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'production_movements' });
movementSchema.index({ organizationId: 1, stockItemId: 1, sourceId: 1, kind: 1 }, { unique: true, name: 'uq_stock_movement_source' });
movementSchema.index({ organizationId: 1, createdAt: -1 }, { name: 'idx_stock_movement_history' });

const productionLineSchema = new Schema({
  stockItemId: { type: String, ref: 'Ingredient', required: true },
  name: { type: String, required: true },
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, enum: ['g', 'ml', 'piece'], required: true },
  unitCostTnd: { type: Number, required: true, min: 0 },
  lineCostTnd: { type: Number, required: true, min: 0 },
}, { _id: false });
const productionRunSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  organizationId: { type: String, ref: 'Organization', required: true, index: true },
  recipeId: { type: String, ref: 'Recipe', required: true, index: true },
  recipeName: { type: String, required: true },
  portions: { type: Number, required: true, min: 1, max: 10000 },
  idempotencyKey: { type: String, required: true, maxlength: 100 },
  ingredients: { type: [productionLineSchema], required: true },
  materialCostTnd: { type: Number, required: true, min: 0 },
  recordedByMembershipId: { type: String, required: true },
  note: { type: String, default: null, maxlength: 500 },
  producedAt: { type: Date, default: Date.now },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'production_runs' });
productionRunSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true, name: 'uq_production_idempotency' });
productionRunSchema.index({ organizationId: 1, producedAt: -1 }, { name: 'idx_production_history' });

const dishImageSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  organizationId: { type: String, ref: 'Organization', required: true, index: true },
  recipeId: { type: String, ref: 'Recipe', required: true, index: true },
  contentType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
  data: { type: Buffer, required: true },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'dish_images' });
dishImageSchema.index({ recipeId: 1 }, { unique: true, name: 'uq_dish_image_recipe' });

const dishModelSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  organizationId: { type: String, ref: 'Organization', required: true, index: true },
  recipeId: { type: String, ref: 'Recipe', required: true, index: true },
  contentType: { type: String, enum: ['model/gltf-binary'], required: true, default: 'model/gltf-binary' },
  data: { type: Buffer, required: true },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'dish_models' });
dishModelSchema.index({ recipeId: 1 }, { unique: true, name: 'uq_dish_model_recipe' });

const cached = mongoose.models;
export const Recipe = cached.Recipe ?? mongoose.model('Recipe', recipeSchema);
export const StockItem = cached.StockItem ?? mongoose.model('StockItem', stockItemSchema);
// Garde un nom Mongoose distinct du journal du module Inventaire (collection stock_movements).
export const ProductionMovement = cached.ProductionMovement ?? mongoose.model('ProductionMovement', movementSchema);
export const ProductionRun = cached.ProductionRun ?? mongoose.model('ProductionRun', productionRunSchema);
export const DishImage = cached.DishImage ?? mongoose.model('DishImage', dishImageSchema);
export const DishModel = cached.DishModel ?? mongoose.model('DishModel', dishModelSchema);
