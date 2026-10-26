import { randomUUID } from 'node:crypto';
import type { Model } from 'mongoose';
import { OrganizationModel as Organization } from '@/models/organization';
import { PurchaseRequest, SupplierProduct } from '@/models/marketplace';
import { Permission } from '@/lib/permissions';
import { PurchaseStatus } from '../lib/marketplace.enums';
import { simulatedPurchaseStock } from './simulated-stock.adapter';
import { inStockTransaction } from './production-stock';
import type { StockPort } from './stock.port';

const OBJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const round = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
const id = (value: any) => value?._id?.toString?.() ?? value?.toString?.() ?? null;
// Some earlier purchase documents were imported with embedded lines lacking _id.
// Product IDs are unique within a cart and provide a stable line key for those records.
const purchaseLineId = (line: any) => line?._id?.toString?.() ?? id(line?.productId);
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const finiteAmount = (value: unknown) => typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;

function fail(deps: any, status: number, code: string, message: string, fields?: Record<string, string>): never {
  deps.fail(status, code, message, fields);
  throw Object.assign(new Error(message), { status, code, fields });
}

function amountPrecisionOk(value: number) {
  return Number.isFinite(value) && value > 0 && Math.abs(value * 1000 - Math.round(value * 1000)) < 0.00001;
}

function totals(purchase: any) {
  const totalReceivedTnd = round((purchase.lines ?? []).reduce((sum: number, line: any) => sum + Number(line.receivedQuantity ?? 0) * Number(line.unitPriceTnd), 0));
  const totalAcceptedTnd = round((purchase.lines ?? []).reduce((sum: number, line: any) => sum + Number(line.acceptedQuantity ?? 0) * Number(line.unitPriceTnd), 0));
  const totalPaidTnd = round((purchase.payments ?? []).reduce((sum: number, payment: any) => sum + (payment.cancelledAt ? 0 : Number(payment.amountTnd)), 0));
  return { totalReceivedTnd, totalAcceptedTnd, totalPaidTnd, balanceDueTnd: round(Math.max(0, totalAcceptedTnd - totalPaidTnd)) };
}

function purchaseView(purchase: any, includePayments = true) {
  const amounts = totals(purchase);
  const buyer = purchase.buyerOrganizationId;
  const seller = purchase.sellerOrganizationId;
  return {
    id: id(purchase),
    buyerOrganizationId: id(buyer),
    buyerOrganizationName: buyer?.name ?? null,
    sellerOrganizationId: id(seller),
    sellerOrganizationName: seller?.name ?? null,
    status: purchase.status,
    lines: (purchase.lines ?? []).map((line: any) => ({
      id: purchaseLineId(line), productId: id(line.productId), productName: line.productName, unit: line.unit,
      unitPriceTnd: line.unitPriceTnd, quantity: line.quantity,
      receivedQuantity: line.receivedQuantity ?? 0, acceptedQuantity: line.acceptedQuantity ?? 0,
      cancelledQuantity: line.cancelledQuantity ?? 0,
      remainingQuantity: round(Math.max(0, Number(line.quantity) - Number(line.receivedQuantity ?? 0) - Number(line.cancelledQuantity ?? 0))),
      lineTotalTnd: round(Number(line.quantity) * Number(line.unitPriceTnd)),
    })),
    totalTnd: purchase.totalTnd,
    ...amounts,
    payments: includePayments ? (purchase.payments ?? []).map((payment: any) => ({
      id: id(payment), amountTnd: payment.amountTnd, method: payment.method,
      recordedAt: payment.recordedAt, recordedByMembershipId: payment.recordedByMembershipId,
      cancelledAt: payment.cancelledAt ?? null, cancelledByMembershipId: payment.cancelledByMembershipId ?? null,
      cancellationReason: payment.cancellationReason ?? null,
    })) : undefined,
    receipts: (purchase.receipts ?? []).map((receipt: any) => ({
      receiptId: receipt.receiptId, receivedAt: receipt.receivedAt,
      lines: (receipt.lines ?? []).map((line: any) => ({ ...(line.toObject?.() ?? line) })),
    })),
    events: purchase.events ?? [],
    rejectionReason: purchase.rejectionReason ?? null,
    closureReason: purchase.closureReason ?? null,
    version: purchase.version,
    createdAt: purchase.createdAt,
    updatedAt: purchase.updatedAt,
  };
}

async function findAccessiblePurchase(purchaseId: string, organizationId: string) {
  if (!OBJECT_ID.test(purchaseId)) return null;
  return (PurchaseRequest as Model<any>).findOne({
    _id: purchaseId,
    $or: [{ buyerOrganizationId: organizationId }, { sellerOrganizationId: organizationId }],
  }).populate('buyerOrganizationId', 'name').populate('sellerOrganizationId', 'name');
}

function requireOrganizationType(auth: any, expected: 'RESTAURANT' | 'SUPPLIER', deps: any): string {
  if (!auth.organizationId || auth.organization?.type !== expected) fail(deps, 404, 'NOT_FOUND', 'Rubrique Marketplace introuvable dans cette organisation.');
  return auth.organizationId;
}

function validatePhotoUrl(value: unknown) {
  const candidate = text(value);
  if (!candidate) return null;
  if (candidate.length > 1000 || (!candidate.startsWith('/') && !/^https:\/\//i.test(candidate))) return undefined;
  return candidate;
}

async function listCatalog(auth: any, request: Request, deps: any) {
  if (auth.organization?.type === 'SUPPLIER') {
    deps.allowed(auth, Permission.SUPPLIER_CATALOG_MANAGE);
    const supplierOrganizationId = requireOrganizationType(auth, 'SUPPLIER', deps);
    const products: any[] = await (SupplierProduct as Model<any>).find({ supplierOrganizationId }).sort({ available: -1, name: 1 }).lean();
    const supplier: any = await (Organization as Model<any>).findById(supplierOrganizationId).select('name').lean();
    return deps.json({ suppliers: [{ id: supplierOrganizationId, name: supplier?.name ?? '' }], products: products.map(product => ({ id: id(product), supplierOrganizationId, supplierName: supplier?.name ?? '', name: product.name, unit: product.unit, priceTnd: product.priceTnd, available: product.available, photoUrl: product.photoUrl ?? null })) });
  }

  deps.allowed(auth, Permission.PURCHASE_REQUEST);
  requireOrganizationType(auth, 'RESTAURANT', deps);
  const supplierFilter = new URL(request.url).searchParams.get('supplierId');
  if (supplierFilter && !OBJECT_ID.test(supplierFilter)) return fail(deps, 404, 'NOT_FOUND', 'Fournisseur introuvable.');
  const suppliers: any[] = await (Organization as Model<any>).find({ type: 'SUPPLIER', status: 'ACTIVE', ...(supplierFilter ? { _id: supplierFilter } : {}) }).select('_id name activity').sort({ name: 1 }).lean();
  const supplierIds = suppliers.map(supplier => supplier._id);
  const products: any[] = supplierIds.length ? await (SupplierProduct as Model<any>).find({ supplierOrganizationId: { $in: supplierIds }, available: true }).sort({ name: 1 }).lean() : [];
  const names = new Map(suppliers.map(supplier => [id(supplier), supplier.name]));
  return deps.json({
    suppliers: suppliers.map(supplier => ({ id: id(supplier), name: supplier.name, activity: supplier.activity ?? null })),
    products: products.map(product => ({ id: id(product), supplierOrganizationId: id(product.supplierOrganizationId), supplierName: names.get(id(product.supplierOrganizationId)) ?? '', name: product.name, unit: product.unit, priceTnd: product.priceTnd, available: product.available, photoUrl: product.photoUrl ?? null })),
  });
}

async function createProduct(request: Request, auth: any, deps: any) {
  deps.allowed(auth, Permission.SUPPLIER_CATALOG_MANAGE);
  const supplierOrganizationId = requireOrganizationType(auth, 'SUPPLIER', deps);
  const payload = await deps.body(request);
  const name = text(payload.name); const unit = text(payload.unit); const price = finiteAmount(payload.priceTnd);
  const photoUrl = validatePhotoUrl(payload.photoUrl);
  if (!name || name.length > 120 || !unit || unit.length > 40 || !amountPrecisionOk(price) || photoUrl === undefined) {
    return fail(deps, 400, 'VALIDATION_ERROR', 'Vérifiez le nom, l’unité, le prix et la photo du produit.', {
      name: !name ? 'Le nom du produit est obligatoire.' : 'Le nom ne peut pas dépasser 120 caractères.',
      unit: !unit ? 'L’unité est obligatoire.' : 'L’unité ne peut pas dépasser 40 caractères.',
      priceTnd: 'Saisissez un prix positif avec au plus trois décimales.',
      photoUrl: 'Utilisez une adresse HTTPS ou un chemin local commençant par /.',
    });
  }
  const product: any = await (SupplierProduct as Model<any>).create({ supplierOrganizationId, name, unit, priceTnd: round(price), available: payload.available !== false, photoUrl });
  await deps.audit(auth, 'SUPPLIER_PRODUCT_CREATED', { type: 'SUPPLIER_PRODUCT', id: id(product), label: product.name });
  const supplier: any = auth.organization;
  return deps.json({ product: { id: id(product), supplierOrganizationId, supplierName: supplier.name, name: product.name, unit: product.unit, priceTnd: product.priceTnd, available: product.available, photoUrl: product.photoUrl } }, 201);
}

async function updateProduct(request: Request, productId: string, auth: any, deps: any) {
  deps.allowed(auth, Permission.SUPPLIER_CATALOG_MANAGE);
  const supplierOrganizationId = requireOrganizationType(auth, 'SUPPLIER', deps);
  if (!OBJECT_ID.test(productId)) return fail(deps, 404, 'NOT_FOUND', 'Produit introuvable.');
  const payload = await deps.body(request);
  const set: Record<string, unknown> = {};
  if (payload.name !== undefined) { const value = text(payload.name); if (!value || value.length > 120) return fail(deps, 400, 'VALIDATION_ERROR', 'Le nom du produit est obligatoire (120 caractères maximum).'); set.name = value; }
  if (payload.unit !== undefined) { const value = text(payload.unit); if (!value || value.length > 40) return fail(deps, 400, 'VALIDATION_ERROR', 'L’unité est obligatoire (40 caractères maximum).'); set.unit = value; }
  if (payload.priceTnd !== undefined) { const value = finiteAmount(payload.priceTnd); if (!amountPrecisionOk(value)) return fail(deps, 400, 'VALIDATION_ERROR', 'Saisissez un prix positif avec au plus trois décimales.'); set.priceTnd = round(value); }
  if (payload.available !== undefined) { if (typeof payload.available !== 'boolean') return fail(deps, 400, 'VALIDATION_ERROR', 'La disponibilité doit être vraie ou fausse.'); set.available = payload.available; }
  if (payload.photoUrl !== undefined) { const value = validatePhotoUrl(payload.photoUrl); if (value === undefined) return fail(deps, 400, 'VALIDATION_ERROR', 'Utilisez une adresse HTTPS ou un chemin local commençant par /.'); set.photoUrl = value; }
  if (!Object.keys(set).length) return fail(deps, 400, 'VALIDATION_ERROR', 'Aucune modification de produit à enregistrer.');
  const product: any = await (SupplierProduct as Model<any>).findOneAndUpdate({ _id: productId, supplierOrganizationId }, { $set: set }, { new: true, runValidators: true });
  if (!product) return fail(deps, 404, 'NOT_FOUND', 'Produit introuvable.');
  await deps.audit(auth, 'SUPPLIER_PRODUCT_UPDATED', { type: 'SUPPLIER_PRODUCT', id: id(product), label: product.name }, set);
  return deps.json({ product: { id: id(product), supplierOrganizationId, supplierName: auth.organization.name, name: product.name, unit: product.unit, priceTnd: product.priceTnd, available: product.available, photoUrl: product.photoUrl ?? null } });
}

async function listPurchases(auth: any, deps: any) {
  let filter: Record<string, unknown>;
  let includePayments = true;
  if (auth.organization?.type === 'SUPPLIER') {
    deps.allowed(auth, Permission.SUPPLIER_ORDERS_MANAGE);
    const sellerOrganizationId = requireOrganizationType(auth, 'SUPPLIER', deps);
    filter = {
      sellerOrganizationId,
      status: { $nin: [PurchaseStatus.PENDING_APPROVAL, PurchaseStatus.CANCELLED] },
      $or: [{ status: { $ne: PurchaseStatus.CLOSED } }, { approvedByMembershipId: { $ne: null } }],
    };
    includePayments = auth.permissions.includes(Permission.SUPPLIER_PAYMENTS_MANAGE);
  } else {
    if (![Permission.PURCHASE_REQUEST, Permission.PURCHASE_APPROVE, Permission.PURCHASE_RECEIVE, Permission.COSTS_VIEW].some(permission => auth.permissions.includes(permission))) {
      return fail(deps, 403, 'FORBIDDEN', "Vous n'avez pas le droit de consulter les demandes d’achat.");
    }
    const buyerOrganizationId = requireOrganizationType(auth, 'RESTAURANT', deps);
    filter = { buyerOrganizationId };
  }
  const records: any[] = await (PurchaseRequest as Model<any>).find(filter).populate('buyerOrganizationId', 'name').populate('sellerOrganizationId', 'name').sort({ createdAt: -1 }).limit(100).lean();
  return deps.json({ items: records.map(record => purchaseView(record, includePayments)), total: records.length });
}

async function createPurchase(request: Request, auth: any, deps: any) {
  deps.allowed(auth, Permission.PURCHASE_REQUEST);
  const buyerOrganizationId = requireOrganizationType(auth, 'RESTAURANT', deps);
  const payload = await deps.body(request);
  const sellerOrganizationId = text(payload.supplierOrganizationId);
  if (!OBJECT_ID.test(sellerOrganizationId)) return fail(deps, 400, 'VALIDATION_ERROR', 'Choisissez un fournisseur actif.');
  const supplier: any = await (Organization as Model<any>).findOne({ _id: sellerOrganizationId, type: 'SUPPLIER', status: 'ACTIVE' }).lean();
  if (!supplier) return fail(deps, 404, 'NOT_FOUND', 'Fournisseur introuvable.');
  if (!Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 50) return fail(deps, 400, 'VALIDATION_ERROR', 'Ajoutez entre 1 et 50 produits à la demande.');
  const productIds = payload.items.map((item: any) => text(item.productId));
  if (productIds.some((productId: string) => !OBJECT_ID.test(productId)) || new Set(productIds).size !== productIds.length) return fail(deps, 400, 'VALIDATION_ERROR', 'Chaque produit doit être valide et unique dans le panier.');
  const products: any[] = await (SupplierProduct as Model<any>).find({ _id: { $in: productIds }, supplierOrganizationId: sellerOrganizationId, available: true }).lean();
  if (products.length !== productIds.length) return fail(deps, 400, 'PRODUCT_UNAVAILABLE', 'Un produit n’est plus disponible chez ce fournisseur. Actualisez le catalogue.');
  const byId = new Map(products.map(product => [id(product), product]));
  const lines = payload.items.map((item: any) => {
    const product = byId.get(text(item.productId));
    const quantity = finiteAmount(item.quantity);
    if (!product || !Number.isFinite(quantity) || quantity <= 0 || quantity > 10000 || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.00001) return null;
    return { productId: product._id, productName: product.name, unit: product.unit, unitPriceTnd: product.priceTnd, quantity: round(quantity), receivedQuantity: 0, acceptedQuantity: 0 };
  });
  if (lines.some((line: any) => !line)) return fail(deps, 400, 'VALIDATION_ERROR', 'Chaque quantité doit être positive, avec au plus trois décimales.');
  const totalTnd = round(lines.reduce((sum: number, line: any) => sum + line.quantity * line.unitPriceTnd, 0));
  const now = new Date();
  const purchase: any = await (PurchaseRequest as Model<any>).create({
    buyerOrganizationId, sellerOrganizationId, status: PurchaseStatus.PENDING_APPROVAL, lines, totalTnd,
    requestedByMembershipId: auth.membershipId,
    events: [{ fromStatus: null, toStatus: PurchaseStatus.PENDING_APPROVAL, action: 'created', actorMembershipId: auth.membershipId, actorRole: auth.role, createdAt: now }],
  });
  await deps.audit(auth, 'PURCHASE_REQUEST_CREATED', { type: 'PURCHASE_REQUEST', id: id(purchase), label: `Demande ${id(purchase).slice(-6)}` }, { sellerOrganizationId, totalTnd });
  await purchase.populate('buyerOrganizationId', 'name'); await purchase.populate('sellerOrganizationId', 'name');
  return deps.json({ purchase: purchaseView(purchase) }, 201);
}

async function transitionPurchase(request: Request, purchaseId: string, auth: any, deps: any) {
  const payload = await deps.body(request);
  const action = text(payload.action);
  const reason = text(payload.reason);
  const buyerOrg = auth.organization?.type === 'RESTAURANT' ? auth.organizationId : null;
  const sellerOrg = auth.organization?.type === 'SUPPLIER' ? auth.organizationId : null;
  const buyerActions = ['approve', 'reject', 'cancel'];
  const sellerActions = ['accept', 'reject', 'prepare', 'ship'];
  if (buyerActions.includes(action)) {
    deps.allowed(auth, action === 'cancel' ? Permission.PURCHASE_REQUEST : Permission.PURCHASE_APPROVE);
    if (!buyerOrg) return fail(deps, 404, 'NOT_FOUND', 'Demande d’achat introuvable.');
  } else if (sellerActions.includes(action)) {
    deps.allowed(auth, Permission.SUPPLIER_ORDERS_MANAGE);
    if (!sellerOrg) return fail(deps, 404, 'NOT_FOUND', 'Commande fournisseur introuvable.');
  } else return fail(deps, 400, 'VALIDATION_ERROR', 'Action de demande d’achat inconnue.');

  const purchase: any = await findAccessiblePurchase(purchaseId, auth.organizationId);
  if (!purchase) return fail(deps, 404, 'NOT_FOUND', 'Demande ou commande fournisseur introuvable.');
  if (sellerOrg && id(purchase.sellerOrganizationId) === sellerOrg && ([PurchaseStatus.PENDING_APPROVAL, PurchaseStatus.CANCELLED].includes(purchase.status) || (purchase.status === PurchaseStatus.CLOSED && !purchase.approvedByMembershipId))) return fail(deps, 404, 'NOT_FOUND', 'Commande fournisseur introuvable.');
  const status = purchase.status as PurchaseStatus;
  let nextStatus: PurchaseStatus;
  let field: 'buyerOrganizationId' | 'sellerOrganizationId';
  if (action === 'approve' && buyerOrg && id(purchase.buyerOrganizationId) === buyerOrg && status === PurchaseStatus.PENDING_APPROVAL) {
    nextStatus = PurchaseStatus.SENT_TO_SUPPLIER; field = 'buyerOrganizationId';
  } else if (action === 'reject' && buyerOrg && id(purchase.buyerOrganizationId) === buyerOrg && status === PurchaseStatus.PENDING_APPROVAL) {
    nextStatus = PurchaseStatus.REJECTED; field = 'buyerOrganizationId';
  } else if (action === 'cancel' && buyerOrg && id(purchase.buyerOrganizationId) === buyerOrg && status === PurchaseStatus.PENDING_APPROVAL) {
    nextStatus = PurchaseStatus.CANCELLED; field = 'buyerOrganizationId';
  } else if (action === 'reject' && sellerOrg && id(purchase.sellerOrganizationId) === sellerOrg && status === PurchaseStatus.SENT_TO_SUPPLIER) {
    nextStatus = PurchaseStatus.REJECTED; field = 'sellerOrganizationId';
  } else if (action === 'accept' && sellerOrg && id(purchase.sellerOrganizationId) === sellerOrg && status === PurchaseStatus.SENT_TO_SUPPLIER) {
    nextStatus = PurchaseStatus.ACCEPTED; field = 'sellerOrganizationId';
  } else if (action === 'prepare' && sellerOrg && id(purchase.sellerOrganizationId) === sellerOrg && status === PurchaseStatus.ACCEPTED) {
    nextStatus = PurchaseStatus.PREPARING; field = 'sellerOrganizationId';
  } else if (action === 'ship' && sellerOrg && id(purchase.sellerOrganizationId) === sellerOrg && status === PurchaseStatus.PREPARING) {
    nextStatus = PurchaseStatus.SHIPPED; field = 'sellerOrganizationId';
  } else return fail(deps, 409, 'PURCHASE_TRANSITION_INVALID', 'Cette action n’est pas possible pour le statut actuel de la demande.');
  if (action === 'reject' && !reason) return fail(deps, 400, 'VALIDATION_ERROR', 'Le motif du refus est obligatoire.', { reason: 'Saisissez le motif du refus.' });

  const at = new Date();
  const set: Record<string, unknown> = { status: nextStatus };
  if (action === 'approve') set.approvedByMembershipId = auth.membershipId;
  if (action === 'reject') set.rejectionReason = reason;
  const updated: any = await (PurchaseRequest as Model<any>).findOneAndUpdate(
    { _id: purchase._id, [field]: auth.organizationId, status, version: purchase.version },
    { $set: set, $push: { events: { fromStatus: status, toStatus: nextStatus, action, actorMembershipId: auth.membershipId, actorRole: auth.role, reason: reason || null, createdAt: at } }, $inc: { version: 1 } },
    { new: true, runValidators: true },
  ).populate('buyerOrganizationId', 'name').populate('sellerOrganizationId', 'name');
  if (!updated) return fail(deps, 409, 'PURCHASE_VERSION_CONFLICT', 'La demande a été modifiée ailleurs. Actualisez la liste.');
  await deps.audit(auth, `PURCHASE_${action.toUpperCase()}`, { type: 'PURCHASE_REQUEST', id: id(updated), label: `Demande ${id(updated).slice(-6)}` }, { fromStatus: status, toStatus: nextStatus, reason: reason || null });
  return deps.json({ purchase: purchaseView(updated) });
}

async function receivePurchase(request: Request, purchaseId: string, auth: any, deps: any, stockPort: StockPort) {
  deps.allowed(auth, Permission.PURCHASE_RECEIVE);
  const buyerOrganizationId = requireOrganizationType(auth, 'RESTAURANT', deps);
  const purchase: any = await findAccessiblePurchase(purchaseId, buyerOrganizationId);
  if (!purchase || id(purchase.buyerOrganizationId) !== buyerOrganizationId) return fail(deps, 404, 'NOT_FOUND', 'Demande d’achat introuvable.');
  if (![PurchaseStatus.SHIPPED, PurchaseStatus.PARTIALLY_RECEIVED].includes(purchase.status)) return fail(deps, 409, 'PURCHASE_NOT_SHIPPED', 'La commande doit être expédiée avant sa réception.');
  const payload = await deps.body(request);
  if (!Array.isArray(payload.lines) || payload.lines.length < 1 || payload.lines.length > purchase.lines.length) return fail(deps, 400, 'VALIDATION_ERROR', 'Ajoutez au moins une ligne à la réception.');
  const seen = new Set<string>();
  const receiptLines: any[] = [];
  const stockItems: any[] = [];
  const updates = new Map<string, { receivedQuantity: number; acceptedQuantity: number }>();
  for (const input of payload.lines) {
    const lineId = text(input.lineId);
    if (!OBJECT_ID.test(lineId) || seen.has(lineId)) return fail(deps, 400, 'VALIDATION_ERROR', 'Une ligne de réception est invalide ou répétée.');
    seen.add(lineId);
    const line: any = purchase.lines.find((entry: any) => purchaseLineId(entry) === lineId);
    if (!line) return fail(deps, 400, 'VALIDATION_ERROR', 'La ligne ne correspond pas à cette commande.');
    const quantityReceived = finiteAmount(input.quantityReceived);
    const quantityAccepted = input.quantityAccepted === undefined ? quantityReceived : finiteAmount(input.quantityAccepted);
    const remaining = round(Number(line.quantity) - Number(line.receivedQuantity ?? 0) - Number(line.cancelledQuantity ?? 0));
    if (!Number.isFinite(quantityReceived) || quantityReceived < 0 || quantityReceived > remaining + 0.0001 || Math.abs(quantityReceived * 1000 - Math.round(quantityReceived * 1000)) > 0.00001) return fail(deps, 400, 'RECEIPT_QUANTITY_EXCEEDS_ORDER', 'La quantité reçue ne peut pas dépasser la quantité restante de la commande.');
    if (quantityReceived === 0) return fail(deps, 400, 'RECEIPT_QUANTITY_ZERO', 'La quantité reçue doit être supérieure à zéro.');
    if (!Number.isFinite(quantityAccepted) || quantityAccepted < 0 || quantityAccepted > quantityReceived + 0.0001 || Math.abs(quantityAccepted * 1000 - Math.round(quantityAccepted * 1000)) > 0.00001) return fail(deps, 400, 'VALIDATION_ERROR', 'La quantité acceptée doit être comprise entre zéro et la quantité reçue.');
    const discrepancy = text(input.discrepancy || 'NONE');
    if (!['NONE', 'MISSING', 'DAMAGED', 'NON_CONFORMING'].includes(discrepancy)) return fail(deps, 400, 'VALIDATION_ERROR', 'Choisissez un type d’écart valide.');
    const note = text(input.note);
    if (discrepancy !== 'NONE' && !note) return fail(deps, 400, 'VALIDATION_ERROR', 'Ajoutez une note pour expliquer l’écart.', { note: 'La note est obligatoire en cas d’écart.' });
    updates.set(purchaseLineId(line), { receivedQuantity: round(Number(line.receivedQuantity ?? 0) + quantityReceived), acceptedQuantity: round(Number(line.acceptedQuantity ?? 0) + quantityAccepted) });
    receiptLines.push({ productId: id(line.productId), productName: line.productName, quantityReceived: round(quantityReceived), quantityAccepted: round(quantityAccepted), discrepancy, note: note || null });
    if (quantityAccepted > 0) stockItems.push({ productId: id(line.productId), productName: line.productName, unit: line.unit, quantity: round(quantityAccepted), unitCostTnd: line.unitPriceTnd });
  }
  const nextLines = purchase.lines.map((line: any) => ({
    _id: purchaseLineId(line), productId: line.productId, productName: line.productName, unit: line.unit, unitPriceTnd: line.unitPriceTnd,
    quantity: line.quantity, receivedQuantity: updates.get(purchaseLineId(line))?.receivedQuantity ?? line.receivedQuantity ?? 0,
    acceptedQuantity: updates.get(purchaseLineId(line))?.acceptedQuantity ?? line.acceptedQuantity ?? 0,
    cancelledQuantity: line.cancelledQuantity ?? 0,
  }));
  const anyReceived = nextLines.some((line: any) => line.receivedQuantity > 0);
  const fullyReceived = nextLines.every((line: any) => line.receivedQuantity + 0.0001 >= line.quantity);
  const nextStatus = fullyReceived ? PurchaseStatus.RECEIVED : anyReceived ? PurchaseStatus.PARTIALLY_RECEIVED : purchase.status;
  const at = new Date(); const receiptId = randomUUID();
  const result = await inStockTransaction(async session => {
    const updated: any = await (PurchaseRequest as Model<any>).findOneAndUpdate(
      { _id: purchase._id, buyerOrganizationId, status: purchase.status, version: purchase.version },
      {
        $set: { status: nextStatus, lines: nextLines },
        $push: {
          receipts: { receiptId, lines: receiptLines, receivedByMembershipId: auth.membershipId, receivedAt: at },
          events: { fromStatus: purchase.status, toStatus: nextStatus, action: 'receive', actorMembershipId: auth.membershipId, actorRole: auth.role, createdAt: at },
        },
        $inc: { version: 1 },
      },
      { new: true, runValidators: true },
    ).session(session).populate('buyerOrganizationId', 'name').populate('sellerOrganizationId', 'name');
    if (!updated) return fail(deps, 409, 'PURCHASE_VERSION_CONFLICT', 'La demande a été modifiée ailleurs. Actualisez la liste.');
    let stockResult: Awaited<ReturnType<StockPort['recordPurchaseReceipt']>> = { mode: 'SIMULATED', acceptedItems: 0 };
    if (stockItems.length) stockResult = await stockPort.recordPurchaseReceipt(buyerOrganizationId, { receiptId, purchaseRequestId: id(updated), supplierOrganizationId: id(updated.sellerOrganizationId), receivedByMembershipId: auth.membershipId, items: stockItems }, session);
    return { updated, stockResult };
  });
  const { updated, stockResult } = result;
  await deps.audit(auth, 'PURCHASE_RECEIVED', { type: 'PURCHASE_REQUEST', id: id(updated), label: `Demande ${id(updated).slice(-6)}` }, { receiptId, status: updated.status, stockMode: stockResult.mode });
  return deps.json({ purchase: purchaseView(updated), stock: stockResult });
}

async function recordPayment(request: Request, purchaseId: string, auth: any, deps: any) {
  deps.allowed(auth, Permission.SUPPLIER_PAYMENTS_MANAGE);
  const buyerOrganizationId = requireOrganizationType(auth, 'RESTAURANT', deps);
  const purchase: any = await findAccessiblePurchase(purchaseId, buyerOrganizationId);
  if (!purchase || id(purchase.buyerOrganizationId) !== buyerOrganizationId) return fail(deps, 404, 'NOT_FOUND', 'Demande d’achat introuvable.');
  if (![PurchaseStatus.PARTIALLY_RECEIVED, PurchaseStatus.RECEIVED, PurchaseStatus.CLOSED].includes(purchase.status)) return fail(deps, 409, 'PURCHASE_NOT_RECEIVED', 'Un paiement peut être enregistré après la réception d’au moins une quantité.');
  const payload = await deps.body(request);
  const amountTnd = finiteAmount(payload.amountTnd);
  const method = text(payload.method);
  if (!amountPrecisionOk(amountTnd) || !['CASH', 'TRANSFER', 'CHEQUE', 'OTHER'].includes(method)) return fail(deps, 400, 'VALIDATION_ERROR', 'Saisissez un montant positif et un mode de paiement valide.');
  const { balanceDueTnd } = totals(purchase);
  if (balanceDueTnd <= 0 || amountTnd > balanceDueTnd + 0.0001) return fail(deps, 409, 'PAYMENT_EXCEEDS_BALANCE', 'Le paiement dépasse le solde dû ou la commande est déjà réglée.');
  const payment = { amountTnd: round(amountTnd), method, recordedByMembershipId: auth.membershipId, recordedAt: new Date() };
  const updated: any = await (PurchaseRequest as Model<any>).findOneAndUpdate(
    { _id: purchase._id, buyerOrganizationId, version: purchase.version },
    { $push: { payments: payment }, $inc: { version: 1 } },
    { new: true, runValidators: true },
  ).populate('buyerOrganizationId', 'name').populate('sellerOrganizationId', 'name');
  if (!updated) return fail(deps, 409, 'PURCHASE_VERSION_CONFLICT', 'La demande a été modifiée ailleurs. Actualisez la liste.');
  await deps.audit(auth, 'SUPPLIER_PAYMENT_RECORDED', { type: 'PURCHASE_REQUEST', id: id(updated), label: `Demande ${id(updated).slice(-6)}` }, { amountTnd: payment.amountTnd, method });
  return deps.json({ purchase: purchaseView(updated), payment: purchaseView(updated).payments.at(-1) });
}

async function cancelPayment(request: Request, purchaseId: string, paymentId: string, auth: any, deps: any) {
  deps.allowed(auth, Permission.SUPPLIER_PAYMENTS_MANAGE);
  if (auth.role !== 'PATRON') return fail(deps, 403, 'FORBIDDEN', 'Seul le patron peut annuler un paiement fournisseur.');
  const buyerOrganizationId = requireOrganizationType(auth, 'RESTAURANT', deps);
  const purchase: any = await findAccessiblePurchase(purchaseId, buyerOrganizationId);
  if (!purchase || id(purchase.buyerOrganizationId) !== buyerOrganizationId) return fail(deps, 404, 'NOT_FOUND', 'Demande d’achat introuvable.');
  if (!OBJECT_ID.test(paymentId)) return fail(deps, 404, 'NOT_FOUND', 'Paiement introuvable.');
  const payload = await deps.body(request);
  const reason = text(payload.reason);
  if (!reason) return fail(deps, 400, 'VALIDATION_ERROR', 'Le motif d’annulation du paiement est obligatoire.', { reason: 'Saisissez le motif de l’annulation.' });
  if (reason.length > 500) return fail(deps, 400, 'VALIDATION_ERROR', 'Le motif ne peut pas dépasser 500 caractères.');
  const payment: any = purchase.payments.find((entry: any) => id(entry) === paymentId);
  if (!payment || payment.cancelledAt) return fail(deps, 404, 'NOT_FOUND', 'Paiement introuvable ou déjà annulé.');
  const at = new Date();
  const updated: any = await (PurchaseRequest as Model<any>).findOneAndUpdate(
    { _id: purchase._id, buyerOrganizationId, version: purchase.version, payments: { $elemMatch: { _id: payment._id, cancelledAt: null } } },
    {
      $set: { 'payments.$.cancelledAt': at, 'payments.$.cancelledByMembershipId': auth.membershipId, 'payments.$.cancellationReason': reason },
      $push: { events: { fromStatus: purchase.status, toStatus: purchase.status, action: 'cancel-payment', actorMembershipId: auth.membershipId, actorRole: auth.role, reason, createdAt: at } },
      $inc: { version: 1 },
    },
    { new: true, runValidators: true },
  ).populate('buyerOrganizationId', 'name').populate('sellerOrganizationId', 'name');
  if (!updated) return fail(deps, 409, 'PURCHASE_VERSION_CONFLICT', 'La demande a été modifiée ailleurs. Actualisez la liste.');
  await deps.audit(auth, 'SUPPLIER_PAYMENT_CANCELLED', { type: 'PURCHASE_REQUEST', id: id(updated), label: `Demande ${id(updated).slice(-6)}` }, { paymentId, amountTnd: payment.amountTnd, reason });
  return deps.json({ purchase: purchaseView(updated) });
}

async function closePurchase(request: Request, purchaseId: string, auth: any, deps: any) {
  deps.allowed(auth, Permission.PURCHASE_APPROVE);
  if (auth.role !== 'PATRON') return fail(deps, 403, 'FORBIDDEN', 'Seul le patron peut clôturer une demande d’achat.');
  const buyerOrganizationId = requireOrganizationType(auth, 'RESTAURANT', deps);
  const purchase: any = await findAccessiblePurchase(purchaseId, buyerOrganizationId);
  if (!purchase || id(purchase.buyerOrganizationId) !== buyerOrganizationId) return fail(deps, 404, 'NOT_FOUND', 'Demande d’achat introuvable.');
  const payload = await deps.body(request);
  const reason = text(payload.reason);
  if (!reason) return fail(deps, 400, 'VALIDATION_ERROR', 'Le motif de clôture est obligatoire.', { reason: 'Saisissez le motif de clôture.' });
  if (reason.length > 500) return fail(deps, 400, 'VALIDATION_ERROR', 'Le motif ne peut pas dépasser 500 caractères.');
  const closableStatuses = [PurchaseStatus.PENDING_APPROVAL, PurchaseStatus.SENT_TO_SUPPLIER, PurchaseStatus.ACCEPTED, PurchaseStatus.PREPARING, PurchaseStatus.SHIPPED, PurchaseStatus.PARTIALLY_RECEIVED];
  if (!closableStatuses.includes(purchase.status)) return fail(deps, 409, 'PURCHASE_CANNOT_CLOSE', 'Cette demande n’est pas incomplète ou est déjà clôturée.');
  if (!purchase.lines.some((line: any) => Number(line.quantity) - Number(line.receivedQuantity ?? 0) - Number(line.cancelledQuantity ?? 0) > 0.0001)) return fail(deps, 409, 'PURCHASE_CANNOT_CLOSE', 'Cette demande ne contient plus de reliquat à annuler.');
  const nextLines = purchase.lines.map((line: any) => {
    const received = Number(line.receivedQuantity ?? 0);
    const cancelled = Number(line.cancelledQuantity ?? 0);
    const remaining = round(Math.max(0, Number(line.quantity) - received - cancelled));
    return { _id: line._id, productId: line.productId, productName: line.productName, unit: line.unit, unitPriceTnd: line.unitPriceTnd, quantity: line.quantity, receivedQuantity: received, acceptedQuantity: line.acceptedQuantity ?? 0, cancelledQuantity: round(cancelled + remaining) };
  });
  const at = new Date();
  const updated: any = await (PurchaseRequest as Model<any>).findOneAndUpdate(
    { _id: purchase._id, buyerOrganizationId, status: purchase.status, version: purchase.version },
    { $set: { status: PurchaseStatus.CLOSED, closureReason: reason, lines: nextLines }, $push: { events: { fromStatus: purchase.status, toStatus: PurchaseStatus.CLOSED, action: 'close', actorMembershipId: auth.membershipId, actorRole: auth.role, reason, createdAt: at } }, $inc: { version: 1 } },
    { new: true, runValidators: true },
  ).populate('buyerOrganizationId', 'name').populate('sellerOrganizationId', 'name');
  if (!updated) return fail(deps, 409, 'PURCHASE_VERSION_CONFLICT', 'La demande a été modifiée ailleurs. Actualisez la liste.');
  await deps.audit(auth, 'PURCHASE_CLOSED', { type: 'PURCHASE_REQUEST', id: id(updated), label: `Demande ${id(updated).slice(-6)}` }, { reason, cancelledRemainder: true });
  return deps.json({ purchase: purchaseView(updated) });
}

async function listSupplierPayments(auth: any, deps: any) {
  deps.allowed(auth, Permission.SUPPLIER_PAYMENTS_MANAGE);
  const sellerOrganizationId = requireOrganizationType(auth, 'SUPPLIER', deps);
  const records: any[] = await (PurchaseRequest as Model<any>).find({
    sellerOrganizationId,
    status: { $nin: [PurchaseStatus.PENDING_APPROVAL, PurchaseStatus.CANCELLED] },
    $or: [{ status: { $ne: PurchaseStatus.CLOSED } }, { approvedByMembershipId: { $ne: null } }],
  }).populate('buyerOrganizationId', 'name').populate('sellerOrganizationId', 'name').sort({ updatedAt: -1 }).limit(100).lean();
  return deps.json({ items: records.map(record => {
    const view = purchaseView(record);
    return { purchaseRequestId: view.id, buyerOrganizationName: view.buyerOrganizationName, status: view.status, totalReceivedTnd: view.totalReceivedTnd, totalAcceptedTnd: view.totalAcceptedTnd, totalPaidTnd: view.totalPaidTnd, balanceDueTnd: view.balanceDueTnd, payments: view.payments };
  }) });
}

export async function handleMarketplaceApi(request: Request, path: string[], auth: any, deps: any) {
  const method = request.method.toUpperCase();
  const stockPort: StockPort = deps.stockPort ?? simulatedPurchaseStock;
  if (path.length === 1 && method === 'GET') {
    return listPurchases(auth, deps);
  }
  if (path.length === 2 && path[1] === 'catalog' && method === 'GET') return listCatalog(auth, request, deps);
  if (path.length === 3 && path[1] === 'catalog' && path[2] === 'products' && method === 'POST') return createProduct(request, auth, deps);
  if (path.length === 4 && path[1] === 'catalog' && path[2] === 'products' && method === 'PATCH') return updateProduct(request, path[3], auth, deps);
  if (path.length === 2 && path[1] === 'requests' && method === 'GET') return listPurchases(auth, deps);
  if (path.length === 2 && path[1] === 'requests' && method === 'POST') return createPurchase(request, auth, deps);
  if (path.length === 2 && path[1] === 'payments' && method === 'GET') return listSupplierPayments(auth, deps);
  if (path.length === 3 && path[1] === 'requests' && method === 'GET') {
    const orgId = deps.organization(auth);
    if (auth.organization?.type === 'SUPPLIER') deps.allowed(auth, Permission.SUPPLIER_ORDERS_MANAGE);
    else if (auth.organization?.type === 'RESTAURANT') {
      if (![Permission.PURCHASE_REQUEST, Permission.PURCHASE_APPROVE, Permission.PURCHASE_RECEIVE, Permission.COSTS_VIEW].some(permission => auth.permissions.includes(permission))) return fail(deps, 403, 'FORBIDDEN', "Vous n'avez pas le droit de consulter les demandes d’achat.");
    }
    const purchase: any = await findAccessiblePurchase(path[2], orgId);
    if (!purchase) return fail(deps, 404, 'NOT_FOUND', 'Demande ou commande fournisseur introuvable.');
    if (auth.organization?.type === 'SUPPLIER' && ([PurchaseStatus.PENDING_APPROVAL, PurchaseStatus.CANCELLED].includes(purchase.status) || (purchase.status === PurchaseStatus.CLOSED && !purchase.approvedByMembershipId))) return fail(deps, 404, 'NOT_FOUND', 'Commande fournisseur introuvable.');
    return deps.json({ purchase: purchaseView(purchase) });
  }
  if (path.length === 4 && path[1] === 'requests' && path[3] === 'transitions' && method === 'POST') return transitionPurchase(request, path[2], auth, deps);
  if (path.length === 4 && path[1] === 'requests' && path[3] === 'receipts' && method === 'POST') return receivePurchase(request, path[2], auth, deps, stockPort);
  if (path.length === 6 && path[1] === 'requests' && path[3] === 'payments' && path[5] === 'cancel' && method === 'POST') return cancelPayment(request, path[2], path[4], auth, deps);
  if (path.length === 4 && path[1] === 'requests' && path[3] === 'close' && method === 'POST') return closePurchase(request, path[2], auth, deps);
  if (path.length === 4 && path[1] === 'requests' && path[3] === 'payments' && method === 'POST') return recordPayment(request, path[2], auth, deps);
  return deps.json({ statusCode: 404, code: 'NOT_FOUND', message: 'Route Marketplace introuvable.' }, 404);
}
