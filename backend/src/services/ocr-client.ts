import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../lib/errors';
import { loadEnv } from '../lib/env';
import type { ScanExtractedLine } from '../models/ai-scan';

export interface OcrDraft {
  lines: ScanExtractedLine[];
  supplierName: string | null;
  total: number | null;
  confidence: number;
}

const UNIT_ALLOWED = new Set(['g', 'kg', 'ml', 'L', 'piece']);
const MAX_LINES = 200;

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Verifie la reponse DU SERVICE avant qu'elle n'atteigne la base : on refuse
 * plutot que d'ecrire une forme inattendue. Exporte pour etre teste sans reseau.
 */
export function parseOcrResponse(data: unknown): OcrDraft {
  if (typeof data !== 'object' || data === null || !Array.isArray((data as Record<string, unknown>).lines)) {
    throw new AppError(502, 'OCR_BAD_RESPONSE', 'Réponse invalide du service de reconnaissance.');
  }
  const payload = data as Record<string, unknown>;
  const lines: ScanExtractedLine[] = [];
  for (const item of (payload.lines as unknown[]).slice(0, MAX_LINES)) {
    if (typeof item !== 'object' || item === null) continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.raw !== 'string' || raw.raw.trim() === '') continue;
    lines.push({
      raw: raw.raw.slice(0, 255),
      name: typeof raw.name === 'string' && raw.name.trim() !== '' ? raw.name.slice(0, 120) : null,
      quantity: nullableNumber(raw.quantity),
      // Une unite hors famille (g/kg/ml/L/piece) ne vaut rien pour le stock :
      // l'operateur choisira a la main dans l'atelier.
      unit: typeof raw.unit === 'string' && UNIT_ALLOWED.has(raw.unit) ? raw.unit : null,
      price: nullableNumber(raw.price),
    });
  }
  return {
    lines,
    supplierName:
      typeof payload.supplierName === 'string' && payload.supplierName.trim() !== ''
        ? payload.supplierName.slice(0, 120)
        : null,
    total: nullableNumber(payload.total),
    confidence: Math.min(Math.max(nullableNumber(payload.confidence) ?? 0, 0), 1),
  };
}

/** Chemin du fichier televerse, re-controle ici (le client n'est jamais cru). */
function resolveDocumentPath(uploadsDir: string, organizationId: string, documentUrl: string): string {
  const match = /^\/fichiers\/scans\/([0-9a-f-]{36})\/([0-9a-f-]{36}\.(?:jpg|jpeg|png|webp))$/.exec(documentUrl);
  if (!match || match[1] !== organizationId) {
    throw new AppError(502, 'SCAN_DOCUMENT_INVALID', 'Chemin de document invalide pour cette organisation.');
  }
  return path.join(uploadsDir, 'scans', organizationId, match[2]);
}

/**
 * Appelle le microservice OCR interne (ocr-service/, Etape 7). Le service est
 * facultatif : s'il est absent, l'OCR echoue proprement et l'utilisateur saisit
 * les lignes a la main — aucune dependance critique au stock.
 * Port fidele de backend/src/stock/ocr-client.ts (hors NestJS : console).
 */
export function isOcrEnabled(): boolean {
  return loadEnv().ocr.serviceUrl !== null;
}

/**
 * Lit le fichier televerse (chemin re-verifie) et demande sa reconnaissance.
 * Retourne le brouillon ; n'ecrit rien en base (c'est le service scans qui decide).
 */
export async function extractOcr(organizationId: string, documentUrl: string): Promise<OcrDraft> {
  const env = loadEnv();
  const filePath = resolveDocumentPath(env.uploadsDir, organizationId, documentUrl);
  let bytes: Buffer;
  try {
    bytes = await readFile(filePath);
  } catch {
    throw new AppError(502, 'SCAN_FILE_MISSING', 'Fichier introuvable sur le serveur de stockage.');
  }

  const form = new FormData();
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  form.append('file', new Blob([new Uint8Array(bytes)], { type: mime }), path.basename(filePath));

  const headers: Record<string, string> = {};
  if (env.ocr.serviceKey) headers['X-OCR-Key'] = env.ocr.serviceKey;

  let response: Response;
  try {
    response = await fetch(`${env.ocr.serviceUrl}/ocr`, {
      method: 'POST',
      body: form,
      headers,
      signal: AbortSignal.timeout(env.ocr.timeoutMs),
    });
  } catch (err) {
    console.warn(`[ocr] Service OCR injoignable : ${err instanceof Error ? err.message : String(err)}`);
    throw new AppError(502, 'OCR_UNAVAILABLE', 'Service de reconnaissance indisponible pour le moment.');
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.warn(`[ocr] Service OCR en echec (${response.status}) : ${detail.slice(0, 200)}`);
    throw new AppError(502, 'OCR_FAILED', `La reconnaissance a échoué (${response.status}).`);
  }
  return parseOcrResponse(await response.json());
}
