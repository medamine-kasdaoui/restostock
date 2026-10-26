import mongoose, { Schema } from 'mongoose';
import { randomUUID } from 'node:crypto';

const productSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  supplierOrganizationId: { type: String, ref: 'Organization', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  unit: { type: String, required: true, trim: true, maxlength: 40 },
  priceTnd: { type: Number, required: true, min: 0.001 },
  available: { type: Boolean, default: true, index: true },
  photoUrl: { type: String, default: null, maxlength: 1000 },
}, { timestamps: true, collection: 'supplier_products' });
productSchema.index({ supplierOrganizationId: 1, available: 1, name: 1 }, { name: 'idx_supplier_products_catalog' });

const purchaseLineSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  productId: { type: String, ref: 'SupplierProduct', required: true },
  productName: { type: String, required: true },
  unit: { type: String, required: true },
  unitPriceTnd: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 0.001 },
  receivedQuantity: { type: Number, default: 0, min: 0 },
  acceptedQuantity: { type: Number, default: 0, min: 0 },
  cancelledQuantity: { type: Number, default: 0, min: 0 },
}, { _id: true });

const purchaseEventSchema = new Schema({
  fromStatus: { type: String, default: null },
  toStatus: { type: String, required: true },
  action: { type: String, required: true },
  actorMembershipId: { type: String, default: null },
  actorRole: { type: String, required: true },
  reason: { type: String, default: null, maxlength: 500 },
  createdAt: { type: Date, default: Date.now },
}, { _id: false });

const receiptLineSchema = new Schema({
  productId: { type: String, required: true },
  productName: { type: String, required: true },
  quantityReceived: { type: Number, required: true, min: 0 },
  quantityAccepted: { type: Number, required: true, min: 0 },
  discrepancy: { type: String, enum: ['NONE', 'MISSING', 'DAMAGED', 'NON_CONFORMING'], default: 'NONE' },
  note: { type: String, default: null, maxlength: 500 },
}, { _id: false });
const receiptSchema = new Schema({
  receiptId: { type: String, required: true },
  lines: { type: [receiptLineSchema], required: true },
  receivedByMembershipId: { type: String, required: true },
  receivedAt: { type: Date, default: Date.now },
}, { _id: false });

const paymentSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  amountTnd: { type: Number, required: true, min: 0.001 },
  method: { type: String, enum: ['CASH', 'TRANSFER', 'CHEQUE', 'OTHER'], required: true },
  recordedByMembershipId: { type: String, required: true },
  recordedAt: { type: Date, default: Date.now },
  cancelledAt: { type: Date, default: null },
  cancelledByMembershipId: { type: String, default: null },
  cancellationReason: { type: String, default: null, maxlength: 500 },
}, { _id: true });

const purchaseRequestSchema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  buyerOrganizationId: { type: String, ref: 'Organization', required: true },
  sellerOrganizationId: { type: String, ref: 'Organization', required: true },
  status: { type: String, enum: ['PENDING_APPROVAL', 'SENT_TO_SUPPLIER', 'ACCEPTED', 'PREPARING', 'SHIPPED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'REJECTED', 'CANCELLED', 'CLOSED'], default: 'PENDING_APPROVAL', index: true },
  lines: { type: [purchaseLineSchema], required: true },
  totalTnd: { type: Number, required: true, min: 0 },
  requestedByMembershipId: { type: String, required: true },
  approvedByMembershipId: { type: String, default: null },
  rejectionReason: { type: String, default: null, maxlength: 500 },
  closureReason: { type: String, default: null, maxlength: 500 },
  events: { type: [purchaseEventSchema], default: [] },
  receipts: { type: [receiptSchema], default: [] },
  payments: { type: [paymentSchema], default: [] },
  version: { type: Number, default: 1 },
}, { timestamps: true, collection: 'purchase_requests' });
purchaseRequestSchema.index({ buyerOrganizationId: 1, status: 1, createdAt: -1 }, { name: 'idx_purchase_requests_buyer_status' });
purchaseRequestSchema.index({ sellerOrganizationId: 1, status: 1, createdAt: -1 }, { name: 'idx_purchase_requests_seller_status' });

const cached = mongoose.models;
export const SupplierProduct = cached.SupplierProduct ?? mongoose.model('SupplierProduct', productSchema);
export const PurchaseRequest = cached.PurchaseRequest ?? mongoose.model('PurchaseRequest', purchaseRequestSchema);
