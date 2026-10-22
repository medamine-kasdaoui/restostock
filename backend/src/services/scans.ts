import type { NextRequest } from 'next/server';
import type { ClientSession } from 'mongoose';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import type { Page } from '../lib/pagination';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { dec } from '../lib/decimal';
import { toBaseUnit } from '../lib/units';
import { recordAudit } from './audit';
import { isDuplicateKey, withTransaction } from './transaction';
import { requireIngredient } from './stock-calculator';
import { extractOcr, isOcrEnabled } from './ocr-client';
import { AIScanModel, ScanDocumentType, ScanStatus, type AIScan, type ScanExtractedLine } from '../models/ai-scan';
import { LotStatus, StockLotModel } from '../models/stock-lot';
import { MovementSourceType, MovementType, StockMovementModel } from '../models/stock-movement';

export interface ScanView {
  id: string;
  documentUrl: string;
  documentType: ScanDocumentType;
  status: ScanStatus;
  extractedData: { lines: ScanExtractedLine[]; supplierName: string | null; total: number | null } | null;
  errorMessage: string | null;
  confidence: string | null;
  createdBy: string;
  confirmedBy: string | null;
  createdAt: Date;
  confirmedAt: Date | null;
}

/**
 * Scan de facture / bon de livraison (Etape 7). Le resultat OCR est un
 * BROUILLON REVISABLE : le backend ne cree un lot et un mouvement d'entree
 * qu'apres une confirmation explicite. Si l'OCR echoue, l'utilisateur saisit
 * les lignes a la main (meme endpoint de confirmation).
 * Port fidele de backend/src/stock/scans.service.ts.
 */
export async function listScans(
  auth: OrganizationAuthContext,
  query: { page: number; pageSize: number; status?: ScanStatus },
): Promise<Page<ScanView>> {
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (query.status) filter.status = query.status;
  const skip = (query.page - 1) * query.pageSize;
  const [rows, total] = await Promise.all([
    AIScanModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.pageSize),
    AIScanModel.countDocuments(filter),
  ]);
  return { items: rows.map((s) => toView(s)), total, page: query.page, pageSize: query.pageSize };
}

export async function getScan(auth: OrganizationAuthContext, id: string): Promise<ScanView> {
  const scan = await findInOrganization(undefined, auth, id);
  return toView(scan);
}

/** Cree le brouillon, puis lance l'OCR en arriere-plan (Etape 7). */
export async function createScan(
  auth: OrganizationAuthContext,
  dto: { documentUrl: string; documentType: ScanDocumentType },
  req: NextRequest,
): Promise<ScanView> {
  const view = await withTransaction(async (session) => {
    // Idempotence naturelle : chaque televersement genere un chemin de fichier
    // unique, donc re-envoyer le meme formulaire ne cree pas un deuxieme scan.
    const existing = await AIScanModel.findOne({
      organizationId: auth.organizationId,
      documentUrl: dto.documentUrl,
    }).session(session);
    if (existing) return toView(existing.toObject());

    let scan: AIScan;
    try {
      scan = await AIScanModel.create(
        [
          {
            organizationId: auth.organizationId,
            documentUrl: dto.documentUrl,
            documentType: dto.documentType,
            status: ScanStatus.PENDING,
            extractedData: null,
            errorMessage: null,
            confidence: null,
            createdBy: auth.userId,
            confirmedBy: null,
            confirmedAt: null,
          },
        ],
        { session },
      ).then((r) => r[0]);
    } catch (e) {
      // Course avec un envoi simultane (index unique org+documentUrl).
      if (isDuplicateKey(e)) {
        const winner = await AIScanModel.findOne({
          organizationId: auth.organizationId,
          documentUrl: dto.documentUrl,
        }).session(session);
        if (winner) return toView(winner.toObject());
      }
      throw e;
    }
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.AI_SCAN_RECORDED,
        target: { type: 'AISCAN', id: scan._id, label: dto.documentType },
        ip: clientIp(req),
      },
      session,
    );
    return toView(scan);
  });

  // OCR en tache de fond : la reponse HTTP ne doit pas attendre une
  // reconnaissance de plusieurs secondes. Si le service est absent ou en
  // echec, le scan reste saisissable a la main (aucun blocage).
  void runOcr(view.id, auth.organizationId).catch((err: unknown) => {
    console.warn(`[scans] OCR de fond impossible pour le scan ${view.id} : ${err instanceof Error ? err.message : String(err)}`);
  });
  return view;
}

/**
 * Reconnait le document et remplit le brouillon. L'ecriture est CONDITIONNELLE
 * au statut PENDING : un scan confirme ou rejete entre-temps n'est jamais
 * modifie (l'humain reste le maitre du document).
 */
async function runOcr(scanId: string, organizationId: string): Promise<void> {
  const scan = await AIScanModel.findOne({ _id: scanId, organizationId });
  if (!scan || scan.status !== ScanStatus.PENDING) return;
  if (!isOcrEnabled()) return; // OCR non configure : saisie manuelle assumee.

  try {
    const draft = await extractOcr(organizationId, scan.documentUrl);
    // Maj conditionnelle : si l'utilisateur a confirme pendant l'OCR, le
    // filtre echoue silencieusement et le scan confirme reste intact.
    await AIScanModel.updateOne(
      { _id: scanId, organizationId, status: ScanStatus.PENDING },
      {
        $set: {
          extractedData: { lines: draft.lines, supplierName: draft.supplierName, total: draft.total },
          confidence: dec(draft.confidence),
          errorMessage: null,
        },
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await AIScanModel.updateOne(
      { _id: scanId, organizationId, status: ScanStatus.PENDING },
      { $set: { status: ScanStatus.FAILED, errorMessage: message.slice(0, 255) } },
    );
  }
}

/**
 * Relance l'OCR a la demande (bouton « Relancer » de l'atelier). Un echec
 * precedemment marque FAILED revient a l'etat PENDING apres reussite, pour
 * que l'operateur puisse confirmer le brouillon reconstruit.
 */
export async function rerunScanOcr(
  auth: OrganizationAuthContext,
  id: string,
  req: NextRequest,
): Promise<ScanView> {
  const scan = await findInOrganization(undefined, auth, id);
  if (scan.status !== ScanStatus.PENDING && scan.status !== ScanStatus.FAILED) {
    throw Errors.conflict('SCAN_NOT_PENDING', 'Ce scan a déjà été traité.');
  }
  if (!isOcrEnabled()) {
    throw new AppError(503, 'OCR_DISABLED', 'Le service de reconnaissance n’est pas configuré sur ce serveur.');
  }
  await runOcr(id, auth.organizationId);
  const updated = await findInOrganization(undefined, auth, id);
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.AI_SCAN_OCR_RETRIED,
    target: { type: 'AISCAN', id: scan._id, label: scan.documentType },
    details: { status: updated.status },
    ip: clientIp(req),
  });
  return toView(updated);
}

/** Remplace le brouillon par des lignes saisies ou corrigees a la main. */
export async function saveScanDraft(
  auth: OrganizationAuthContext,
  id: string,
  dto: {
    lines: Array<{ raw: string; name?: string; quantity?: string; unit?: string; price?: string }>;
    supplierName?: string;
    total?: number;
  },
): Promise<ScanView> {
  return withTransaction(async (session) => {
    const scan = await findInOrganization(session, auth, id);
    // FAILED ouvre la saisie manuelle (l'OCR a echoue, l'humain prend le relais).
    if (scan.status !== ScanStatus.PENDING && scan.status !== ScanStatus.FAILED) {
      throw Errors.conflict('SCAN_NOT_PENDING', 'Seul un scan en attente peut être modifié.');
    }
    const extractedData = {
      lines: dto.lines.map((l) => ({
        raw: l.raw,
        name: l.name ?? null,
        quantity: l.quantity ? Number(l.quantity) : null,
        unit: l.unit ?? null,
        price: l.price ? Number(l.price) : null,
      })),
      supplierName: dto.supplierName ?? null,
      total: dto.total ?? null,
    };
    // Conditionnel au statut : pas d'ecriture si traite entre-temps.
    const res = await AIScanModel.updateOne(
      {
        _id: scan._id,
        organizationId: auth.organizationId,
        status: { $in: [ScanStatus.PENDING, ScanStatus.FAILED] },
      },
      { $set: { extractedData } },
      { session },
    );
    if (res.matchedCount === 0) throw Errors.conflict('SCAN_NOT_PENDING', 'Seul un scan en attente peut être modifié.');
    scan.extractedData = extractedData as unknown as typeof scan.extractedData;
    return toView(scan);
  });
}

/**
 * Confirmation : verifie chaque ligne, convertit l'unite, puis cree lot +
 * mouvement d'entree dans UNE transaction. Un echec annule tout.
 */
export async function confirmScan(
  auth: OrganizationAuthContext,
  id: string,
  dto: {
    lines: Array<{ ingredientId: string; quantity: string; unit: string; lotNumber?: string; expiryDate?: string; unitCost?: string }>;
    confidence?: number;
  },
  req: NextRequest,
): Promise<ScanView> {
  return withTransaction(async (session) => {
    const scan = await findInOrganization(session, auth, id);
    // FAILED est confirmable : l'OCR a echoue, l'operateur a saisie les lignes.
    if (scan.status !== ScanStatus.PENDING && scan.status !== ScanStatus.FAILED) {
      throw Errors.conflict('SCAN_NOT_PENDING', 'Ce scan a déjà été traité.');
    }
    // Passe le scan a CONFIRMED en PREMIER (ecriture conditionnelle) : deux
    // confirmations concurrentes ne peuvent pas passer toutes les deux — la
    // seconde obtient matchedCount 0 (egal au verrou pessimiste d'origine).
    if (dto.confidence !== undefined) {
      await AIScanModel.updateOne(
        { _id: scan._id, status: { $in: [ScanStatus.PENDING, ScanStatus.FAILED] } },
        { $set: { confidence: dec(dto.confidence) } },
        { session },
      );
    }
    const claimed = await AIScanModel.updateOne(
      {
        _id: scan._id,
        organizationId: auth.organizationId,
        status: { $in: [ScanStatus.PENDING, ScanStatus.FAILED] },
      },
      {
        $set: {
          status: ScanStatus.CONFIRMED,
          confirmedBy: auth.userId,
          confirmedAt: new Date(),
        },
      },
      { session },
    );
    if (claimed.matchedCount === 0) {
      throw Errors.conflict('SCAN_NOT_PENDING', 'Ce scan a déjà été traité.');
    }

    // 1. Verifie toutes les lignes AVANT toute ecriture (echec = annulation).
    const prepared: Array<{
      ingredientId: string;
      baseQty: string;
      lotNumber?: string;
      expiryDate?: string;
      unitCost?: string;
    }> = [];
    for (const line of dto.lines) {
      const ingredient = await requireIngredient(session, auth.organizationId, line.ingredientId);
      const converted = toBaseUnit(Number(line.quantity), line.unit);
      if (!converted) {
        throw new AppError(400, 'UNIT_UNKNOWN', `Unité « ${line.unit} » inconnue pour ${ingredient.name}.`, {
          lines: 'Utilisez g, kg, ml, L ou pièce.',
        });
      }
      if (converted.unit !== ingredient.baseUnit) {
        throw new AppError(
          400,
          'UNIT_MISMATCH',
          `L’unité « ${line.unit} » ne correspond pas à l’unité de base de ${ingredient.name} (${ingredient.baseUnit}).`,
          { lines: 'Choisissez une unité de la même famille (masse, volume ou pièce).' },
        );
      }
      prepared.push({
        ingredientId: ingredient._id,
        baseQty: dec(converted.quantity),
        lotNumber: line.lotNumber,
        expiryDate: line.expiryDate,
        unitCost: line.unitCost,
      });
    }

    // 2. Cree lots + entrees dans CETTE transaction (pas d'appel a un
    //    service qui ouvrirait la sienne : l'atomicite serait perdue).
    let created = 0;
    for (const p of prepared) {
      const lot = (
        await StockLotModel.create(
          [
            {
              organizationId: auth.organizationId,
              ingredientId: p.ingredientId,
              lotNumber: p.lotNumber?.trim() || `SCAN-${scan._id.slice(0, 8).toUpperCase()}`,
              receivedQty: p.baseQty,
              remainingQty: p.baseQty,
              unitCost: p.unitCost ?? null,
              receivedAt: new Date(),
              expiryDate: p.expiryDate ? new Date(p.expiryDate) : null,
              status: LotStatus.ACTIVE,
            },
          ],
          { session },
        )
      )[0];
      await StockMovementModel.create(
        [
          {
            organizationId: auth.organizationId,
            ingredientId: p.ingredientId,
            lotId: lot._id,
            type: MovementType.ENTRY,
            quantity: p.baseQty,
            direction: null,
            reason: null,
            sourceType: MovementSourceType.AI_SCAN,
            sourceId: scan._id,
            idempotencyKey: null,
            createdBy: auth.userId,
          },
        ],
        { session },
      );
      created += 1;
    }

    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.AI_SCAN_CONFIRMED,
        target: { type: 'AISCAN', id: scan._id, label: scan.documentType },
        details: { lines: created },
        ip: clientIp(req),
      },
      session,
    );
    scan.status = ScanStatus.CONFIRMED;
    scan.confirmedBy = auth.userId;
    scan.confirmedAt = new Date();
    if (dto.confidence !== undefined) scan.confidence = dec(dto.confidence);
    return toView(scan);
  });
}

/** Rejet : l'utilisateur choisit la saisie manuelle. Trace pour l'historique. */
export async function rejectScan(
  auth: OrganizationAuthContext,
  id: string,
  dto: { reason?: string },
  req: NextRequest,
): Promise<ScanView> {
  return withTransaction(async (session) => {
    const scan = await findInOrganization(session, auth, id);
    if (scan.status !== ScanStatus.PENDING && scan.status !== ScanStatus.FAILED) {
      throw Errors.conflict('SCAN_NOT_PENDING', 'Ce scan a déjà été traité.');
    }
    // Conditionnel : deux rejets concurrents n'en produisent qu'un seul.
    const res = await AIScanModel.updateOne(
      {
        _id: scan._id,
        organizationId: auth.organizationId,
        status: { $in: [ScanStatus.PENDING, ScanStatus.FAILED] },
      },
      {
        $set: {
          status: ScanStatus.REJECTED,
          confirmedBy: auth.userId,
          confirmedAt: new Date(),
          ...(dto.reason ? { errorMessage: dto.reason.slice(0, 255) } : {}),
        },
      },
      { session },
    );
    if (res.matchedCount === 0) throw Errors.conflict('SCAN_NOT_PENDING', 'Ce scan a déjà été traité.');
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.AI_SCAN_REJECTED,
        target: { type: 'AISCAN', id: scan._id, label: scan.documentType },
        details: { reason: dto.reason ?? null },
        ip: clientIp(req),
      },
      session,
    );
    scan.status = ScanStatus.REJECTED;
    scan.confirmedBy = auth.userId;
    scan.confirmedAt = new Date();
    if (dto.reason) scan.errorMessage = dto.reason.slice(0, 255);
    return toView(scan);
  });
}

async function findInOrganization(
  session: ClientSession | undefined,
  auth: OrganizationAuthContext,
  id: string,
): Promise<AIScan> {
  const found = await AIScanModel.findOne({ _id: id, organizationId: auth.organizationId }).session(session ?? null);
  if (!found) throw Errors.notFound('Scan introuvable.');
  return found;
}

function toView(s: AIScan): ScanView {
  return {
    id: s._id,
    documentUrl: s.documentUrl,
    documentType: s.documentType,
    status: s.status,
    extractedData: (s.extractedData ?? null) as ScanView['extractedData'],
    errorMessage: s.errorMessage ?? null,
    confidence: s.confidence ?? null,
    createdBy: s.createdBy,
    confirmedBy: s.confirmedBy ?? null,
    createdAt: s.createdAt,
    confirmedAt: s.confirmedAt ?? null,
  };
}
