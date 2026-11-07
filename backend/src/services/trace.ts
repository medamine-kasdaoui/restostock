/**
 * RestoStock Trace : suivi d'un lot alimentaire du fournisseur au restaurant.
 *
 * Partage des roles :
 * - MongoDB garde les details du lot et ses documents (ce service) ;
 * - le contrat LotTraceability garde l'identifiant, les adresses, les empreintes
 *   et les etapes. Les transactions sont signees dans MetaMask par le navigateur ;
 *   ce service relit ensuite la blockchain (trace-chain.ts) pour mettre a jour
 *   MongoDB, sans jamais croire le navigateur sur parole.
 */
import { createHash, randomUUID } from 'node:crypto';
import { getAddress, isAddress, verifyMessage } from 'ethers';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { AuditAction } from '../lib/audit-actions';
import { OrganizationType, Permission } from '../lib/permissions';
import { OrganizationModel, OrganizationStatus } from '../models/organization';
import { TraceDocumentModel } from '../models/trace-document';
import { TraceLotModel, TraceStatus, TraceStep, type TraceLot } from '../models/trace-lot';
import { TraceWalletModel } from '../models/trace-wallet';
import { recordAudit } from './audit';
import { isDuplicateKey, withTransaction } from './transaction';
import { chainLotIdFor, isAuthorizedSupplier, loadDeployment, readChainLot, readStepTransaction } from './trace-chain';

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_REGISTRATION_DOCUMENTS = 4;
const ALLOWED_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain']);
const READ_PERMISSIONS = [Permission.SUPPLIER_ORDERS_MANAGE, Permission.PURCHASE_RECEIVE, Permission.PURCHASE_REQUEST, Permission.STOCK_READ];

const invalid = (field: string, message: string) => new AppError(400, 'VALIDATION_ERROR', message, { [field]: message });
type LotDoc = TraceLot & { _id: string; createdAt: Date; updatedAt: Date };

function canRead(auth: OrganizationAuthContext) {
  if (!READ_PERMISSIONS.some(p => auth.permissions.includes(p))) throw Errors.forbidden();
}
function asSupplier(auth: OrganizationAuthContext) {
  if (auth.organizationType !== OrganizationType.SUPPLIER || !auth.permissions.includes(Permission.SUPPLIER_ORDERS_MANAGE)) {
    throw Errors.forbidden('Action réservée au fournisseur.');
  }
}
function asReceiver(auth: OrganizationAuthContext) {
  if (auth.organizationType !== OrganizationType.RESTAURANT || !auth.permissions.includes(Permission.PURCHASE_RECEIVE)) {
    throw Errors.forbidden('Action réservée au restaurant destinataire (réception des achats).');
  }
}
function involved(auth: OrganizationAuthContext, lot: LotDoc) {
  if (lot.supplierOrganizationId !== auth.organizationId && lot.restaurantOrganizationId !== auth.organizationId) throw Errors.notFound();
}

// ---------------------------------------------------------------- Compte MetaMask

/** Message signe dans MetaMask pour prouver que l'organisation detient l'adresse. */
export function walletLinkMessage(organizationId: string, address: string) {
  return `RestoStock Trace\nJe lie ce compte à mon organisation.\nOrganisation : ${organizationId}\nAdresse : ${getAddress(address)}`;
}

export async function getWallet(auth: OrganizationAuthContext, address?: string | null) {
  canRead(auth);
  const wallet = await TraceWalletModel.findById(auth.organizationId).lean();
  const deployment = loadDeployment();
  const linked = wallet?.address ?? null;
  return {
    address: linked,
    organizationType: auth.organizationType,
    /** Fournisseur : autorise par l'administrateur du contrat ? */
    authorizedSupplier: linked && auth.organizationType === OrganizationType.SUPPLIER ? await isAuthorizedSupplier(linked) : null,
    canLink: canLinkWallet(auth),
    message: address && isAddress(address) ? walletLinkMessage(auth.organizationId, address) : null,
    contract: { address: deployment.address, chainId: deployment.chainId },
  };
}

function canLinkWallet(auth: OrganizationAuthContext) {
  return auth.organizationType === OrganizationType.SUPPLIER
    ? auth.permissions.includes(Permission.SUPPLIER_ORDERS_MANAGE)
    : auth.permissions.includes(Permission.SETTINGS_UPDATE);
}

export async function linkWallet(auth: OrganizationAuthContext, body: Record<string, unknown>) {
  if (!canLinkWallet(auth)) throw Errors.forbidden('Seul le responsable de l’organisation peut lier un compte.');
  if (typeof body.address !== 'string' || !isAddress(body.address)) throw invalid('address', 'Adresse Ethereum invalide.');
  if (typeof body.signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(body.signature)) throw invalid('signature', 'Signature invalide.');
  const address = getAddress(body.address);
  let signer: string;
  try { signer = verifyMessage(walletLinkMessage(auth.organizationId, address), body.signature); }
  catch { throw invalid('signature', 'Signature invalide.'); }
  if (signer !== address) throw invalid('signature', 'La signature ne correspond pas à cette adresse.');
  try {
    await TraceWalletModel.findByIdAndUpdate(auth.organizationId, { address, linkedBy: auth.userId }, { upsert: true, setDefaultsOnInsert: true });
  } catch (error) {
    if (isDuplicateKey(error)) throw Errors.conflict('TRACE_WALLET_TAKEN', 'Ce compte est déjà lié à une autre organisation.');
    throw error;
  }
  await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.TRACE_WALLET_LINKED, target: { type: 'TRACE_WALLET', id: auth.organizationId, label: address } });
  return getWallet(auth);
}

/** Restaurants actifs qui ont lie un compte : destinataires possibles d'un lot. */
export async function listRestaurants(auth: OrganizationAuthContext) {
  asSupplier(auth);
  const wallets = await TraceWalletModel.find().lean();
  const orgs = await OrganizationModel.find({ _id: { $in: wallets.map(w => w._id) }, type: OrganizationType.RESTAURANT, status: OrganizationStatus.ACTIVE }).sort({ name: 1 }).lean();
  const byId = new Map(wallets.map(w => [w._id, w.address]));
  return orgs.map(o => ({ id: o._id, name: o.name, address: byId.get(o._id)! }));
}

// ---------------------------------------------------------------- Lots

async function names(lots: LotDoc[]) {
  const ids = [...new Set(lots.flatMap(l => [l.supplierOrganizationId, l.restaurantOrganizationId]))];
  const orgs = await OrganizationModel.find({ _id: { $in: ids } }, { name: 1 }).lean();
  return new Map(orgs.map(o => [o._id, o.name]));
}

function view(lot: LotDoc, orgNames: Map<string, string>, viewer?: OrganizationAuthContext) {
  return {
    id: lot._id,
    chainLotId: lot.chainLotId,
    lotCode: lot.lotCode,
    product: lot.product,
    notes: lot.notes,
    status: lot.status,
    supplier: { organizationId: lot.supplierOrganizationId, name: orgNames.get(lot.supplierOrganizationId) ?? 'Fournisseur', address: lot.supplierAddress },
    restaurant: { organizationId: lot.restaurantOrganizationId, name: orgNames.get(lot.restaurantOrganizationId) ?? 'Restaurant', address: lot.restaurantAddress },
    documents: lot.documents.map(d => ({ id: d._id, step: d.step, name: d.name, mimeType: d.mimeType, size: d.size, sha256: d.sha256, anchored: d.anchored, uploadedAt: d.uploadedAt })),
    transactions: lot.transactions,
    chainMismatch: lot.chainMismatch,
    createdAt: lot.createdAt,
    role: viewer ? (viewer.organizationId === lot.supplierOrganizationId ? 'SUPPLIER' : 'RESTAURANT') : null,
  };
}

export async function listLots(auth: OrganizationAuthContext) {
  canRead(auth);
  const lots = await TraceLotModel.find({ $or: [{ supplierOrganizationId: auth.organizationId }, { restaurantOrganizationId: auth.organizationId }] })
    .sort({ createdAt: -1 }).limit(200).lean() as LotDoc[];
  const orgNames = await names(lots);
  return lots.map(l => view(l, orgNames, auth));
}

export async function getLot(auth: OrganizationAuthContext, id: string) {
  canRead(auth);
  const lot = await TraceLotModel.findById(id).lean() as LotDoc | null;
  if (!lot) throw Errors.notFound();
  involved(auth, lot);
  return view(lot, await names([lot]), auth);
}

function text(form: FormData, field: string, max: number, required = true) {
  const value = form.get(field);
  const s = typeof value === 'string' ? value.trim() : '';
  if (required && !s) throw invalid(field, 'Champ obligatoire.');
  if (s.length > max) throw invalid(field, `${max} caractères maximum.`);
  return s;
}
function date(form: FormData, field: string) {
  const s = text(form, field, 10, false);
  if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw invalid(field, 'Date invalide.');
  return s || null;
}

async function readFile(file: File, field: string) {
  if (file.size === 0) throw invalid(field, 'Fichier vide.');
  if (file.size > MAX_FILE_BYTES) throw invalid(field, 'Fichier trop lourd (2 Mo maximum).');
  if (!ALLOWED_TYPES.has(file.type)) throw invalid(field, 'Formats acceptés : PDF, PNG, JPEG, WebP ou texte.');
  const content = Buffer.from(await file.arrayBuffer());
  return { content, name: file.name.slice(0, 160) || 'document', mimeType: file.type, size: file.size, sha256: '0x' + createHash('sha256').update(content).digest('hex') };
}

/** Etape 1 (MongoDB) : brouillon du lot et de ses documents ; la transaction MetaMask suit. */
export async function createLot(auth: OrganizationAuthContext, form: FormData) {
  asSupplier(auth);
  const supplierWallet = await TraceWalletModel.findById(auth.organizationId).lean();
  if (!supplierWallet) throw Errors.conflict('TRACE_WALLET_REQUIRED', 'Liez d’abord votre compte MetaMask.');

  const restaurantId = text(form, 'restaurantOrganizationId', 60);
  const [restaurant, restaurantWallet] = await Promise.all([
    OrganizationModel.findOne({ _id: restaurantId, type: OrganizationType.RESTAURANT, status: OrganizationStatus.ACTIVE }).lean(),
    TraceWalletModel.findById(restaurantId).lean(),
  ]);
  if (!restaurant || !restaurantWallet) throw invalid('restaurantOrganizationId', 'Restaurant introuvable ou sans compte MetaMask lié.');
  if (restaurantWallet.address === supplierWallet.address) throw invalid('restaurantOrganizationId', 'Le restaurant et le fournisseur doivent avoir des comptes différents.');

  const quantity = Number(text(form, 'quantity', 12));
  if (!Number.isFinite(quantity) || quantity <= 0) throw invalid('quantity', 'Quantité invalide.');
  const files = form.getAll('documents').filter((f): f is File => typeof f !== 'string' && f.size > 0);
  if (files.length > MAX_REGISTRATION_DOCUMENTS) throw invalid('documents', `${MAX_REGISTRATION_DOCUMENTS} documents maximum.`);
  const docs = await Promise.all(files.map(f => readFile(f, 'documents')));

  const _id = randomUUID();
  const now = new Date();
  const documents = docs.map(d => ({ _id: randomUUID(), step: TraceStep.REGISTER, name: d.name, mimeType: d.mimeType, size: d.size, sha256: d.sha256, anchored: false, uploadedAt: now }));
  try {
    await withTransaction(async session => {
      await TraceLotModel.create([{
        _id,
        chainLotId: chainLotIdFor(_id),
        lotCode: text(form, 'lotCode', 60),
        supplierOrganizationId: auth.organizationId,
        restaurantOrganizationId: restaurant._id,
        supplierAddress: supplierWallet.address,
        restaurantAddress: restaurantWallet.address,
        product: {
          name: text(form, 'productName', 120),
          quantity,
          unit: text(form, 'unit', 20),
          origin: text(form, 'origin', 120, false),
          productionDate: date(form, 'productionDate'),
          expiryDate: date(form, 'expiryDate'),
          storage: text(form, 'storage', 120, false),
        },
        notes: text(form, 'notes', 1000, false),
        documents,
        createdBy: auth.userId,
      }], { session });
      if (docs.length) {
        await TraceDocumentModel.create(docs.map((d, i) => ({ _id: documents[i]._id, lotId: _id, organizationId: auth.organizationId, content: d.content, uploadedBy: auth.userId })), { session, ordered: true });
      }
      await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.TRACE_LOT_CREATED, target: { type: 'TRACE_LOT', id: _id, label: text(form, 'lotCode', 60) }, details: { restaurant: restaurant.name, documents: docs.length } }, session);
    });
  } catch (error) {
    if (isDuplicateKey(error)) throw invalid('lotCode', 'Ce code de lot existe déjà.');
    throw error;
  }
  return getLot(auth, _id);
}

/** Document d'expedition (fournisseur) ou de reception (restaurant), avant la transaction. */
export async function addStepDocument(auth: OrganizationAuthContext, id: string, form: FormData) {
  const lot = await TraceLotModel.findById(id);
  if (!lot) throw Errors.notFound();
  involved(auth, lot.toObject() as LotDoc);
  const step = form.get('step');
  if (step === TraceStep.SHIP) {
    asSupplier(auth);
    if (lot.supplierOrganizationId !== auth.organizationId || lot.status !== TraceStatus.REGISTERED) throw Errors.conflict('TRACE_STEP_INVALID', 'Le lot doit être enregistré et non expédié.');
  } else if (step === TraceStep.RECEIVE) {
    asReceiver(auth);
    if (lot.restaurantOrganizationId !== auth.organizationId || lot.status !== TraceStatus.SHIPPED) throw Errors.conflict('TRACE_STEP_INVALID', 'Le lot doit être expédié et non reçu.');
  } else throw invalid('step', 'Étape invalide.');
  const file = form.get('document');
  if (!file || typeof file === 'string') throw invalid('document', 'Fichier manquant.');
  const doc = await readFile(file, 'document');

  // Un seul document par etape : un nouvel envoi remplace celui qui n'est pas encore ancre.
  const previous = lot.documents.filter(d => d.step === step && !d.anchored).map(d => d._id);
  const docId = randomUUID();
  await withTransaction(async session => {
    lot.documents.pull(...previous);
    lot.documents.push({ _id: docId, step, name: doc.name, mimeType: doc.mimeType, size: doc.size, sha256: doc.sha256, anchored: false, uploadedAt: new Date() });
    await lot.save({ session });
    if (previous.length) await TraceDocumentModel.deleteMany({ _id: { $in: previous } }, { session });
    await TraceDocumentModel.create([{ _id: docId, lotId: lot._id, organizationId: auth.organizationId, content: doc.content, uploadedBy: auth.userId }], { session });
  });
  return { id: docId, sha256: doc.sha256 };
}

const STATUS_FROM_CHAIN = { NONE: TraceStatus.DRAFT, REGISTERED: TraceStatus.REGISTERED, SHIPPED: TraceStatus.SHIPPED, RECEIVED: TraceStatus.RECEIVED } as const;
const TX_FIELD = { [TraceStep.REGISTER]: 'register', [TraceStep.SHIP]: 'ship', [TraceStep.RECEIVE]: 'receive' } as const;

/**
 * Met MongoDB en accord avec la blockchain apres une transaction MetaMask :
 * verifie le recu (txHash) sur le noeud, puis recopie l'etat du contrat.
 */
export async function syncLot(auth: OrganizationAuthContext, id: string, body: Record<string, unknown>) {
  const lot = await TraceLotModel.findById(id);
  if (!lot) throw Errors.notFound();
  involved(auth, lot.toObject() as LotDoc);

  if (body.txHash !== undefined) {
    if (typeof body.txHash !== 'string') throw invalid('txHash', 'Hash de transaction invalide.');
    const tx = await readStepTransaction(body.txHash, lot.chainLotId);
    if (!tx) throw Errors.conflict('TRACE_TX_INVALID', 'Transaction introuvable, échouée ou sans rapport avec ce lot.');
    lot.set(`transactions.${TX_FIELD[tx.step]}`, { hash: tx.hash, blockNumber: tx.blockNumber, at: tx.at });
  }

  const chain = await readChainLot(lot.chainLotId);
  const before = lot.status;
  lot.status = STATUS_FROM_CHAIN[chain.status];
  const problems: string[] = [];
  if (chain.status !== 'NONE') {
    if (chain.supplier.toLowerCase() !== lot.supplierAddress.toLowerCase()) problems.push('adresse du fournisseur différente sur la blockchain');
    if (chain.restaurant.toLowerCase() !== lot.restaurantAddress.toLowerCase()) problems.push('adresse du restaurant différente sur la blockchain');
  } else if (before !== TraceStatus.DRAFT) problems.push('lot absent de la blockchain');
  for (const doc of lot.documents) doc.anchored = chain.documents.includes(doc.sha256.toLowerCase());
  const expected = lot.documents.filter(d => (d.step === TraceStep.REGISTER && chain.status !== 'NONE') || (d.step === TraceStep.SHIP && lot.transactions?.ship) || (d.step === TraceStep.RECEIVE && lot.transactions?.receive));
  if (expected.some(d => !d.anchored)) problems.push('empreinte de document absente de la blockchain');
  lot.chainMismatch = problems.length ? problems.join(' ; ') : null;
  await lot.save();

  if (before !== lot.status) {
    await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.TRACE_LOT_STEP_CONFIRMED, target: { type: 'TRACE_LOT', id: lot._id, label: lot.lotCode }, details: { from: before, to: lot.status } });
  }
  return getLot(auth, id);
}

export async function downloadDocument(auth: OrganizationAuthContext, docId: string) {
  canRead(auth);
  const lot = await TraceLotModel.findOne({ 'documents._id': docId }).lean() as LotDoc | null;
  if (!lot) throw Errors.notFound();
  involved(auth, lot);
  const [meta, file] = [lot.documents.find(d => d._id === docId)!, await TraceDocumentModel.findById(docId).lean()];
  if (!file) throw Errors.notFound();
  // .lean() renvoie un Binary BSON, pas un Buffer : on lit ses octets.
  const raw = file.content as unknown;
  const content = Buffer.isBuffer(raw) ? raw : Buffer.from((raw as { buffer: Uint8Array }).buffer);
  return { name: meta.name, mimeType: meta.mimeType, content };
}

/** Page d'historique ouverte par le QR code : aucune donnee de compte ni contenu de document. */
export async function publicLot(id: string) {
  const lot = await TraceLotModel.findById(id).lean() as LotDoc | null;
  if (!lot) throw Errors.notFound();
  const deployment = loadDeployment();
  const { notes: _notes, role: _role, ...rest } = view(lot, await names([lot]));
  return { ...rest, contract: { address: deployment.address, chainId: deployment.chainId, deployBlock: deployment.deployBlock } };
}
