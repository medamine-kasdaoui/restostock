/**
 * Types et libelles du module 2 (Inventaire). Miroir COTE INTERFACE des vues
 * renvoyees par backend/src/stock/ (IngredientView, MovementView, ...).
 * Les quantites arrivent en chaine decimal (RG-03) : on les affiche telles quelles.
 */

export type BaseUnit = "G" | "ML" | "PIECE";

export type MovementType = "ENTRY" | "EXIT" | "LOSS" | "CORRECTION";
export type MovementDirection = "INCREASE" | "DECREASE";
export type MovementSourceType = "MANUAL" | "INVENTORY" | "AI_SCAN";

export type LotStatus = "ACTIVE" | "CONSUMED" | "EXPIRED" | "DISCARDED";
export type AlertType = "LOW_STOCK" | "OUT_OF_STOCK" | "EXPIRY_SOON" | "EXPIRED";
export type AlertStatus = "OPEN" | "RESOLVED";
export type InventoryStatus = "IN_PROGRESS" | "VALIDATED" | "CANCELLED";
export type ScanStatus = "PENDING" | "CONFIRMED" | "REJECTED" | "FAILED";
export type ScanDocumentType = "INVOICE" | "DELIVERY_NOTE";

export interface CategoryView {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  ingredientsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface IngredientView {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  baseUnit: BaseUnit;
  minStock: string;
  expiryWarningDays: number;
  location: string | null;
  active: boolean;
  stock: string;
  belowMinStock: boolean;
  lotsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LotView {
  id: string;
  ingredientId: string;
  ingredientName: string;
  lotNumber: string;
  receivedQty: string;
  remainingQty: string;
  unitCost: string | null;
  receivedAt: string | null;
  expiryDate: string | null;
  status: LotStatus;
  createdAt: string;
}

export interface MovementView {
  id: string;
  ingredientId: string;
  ingredientName: string;
  lotId: string | null;
  lotNumber: string | null;
  type: MovementType;
  direction: MovementDirection | null;
  quantity: string;
  reason: string | null;
  sourceType: MovementSourceType;
  createdBy: string;
  createdAt: string;
}

export interface AlertView {
  id: string;
  ingredientId: string;
  ingredientName: string;
  type: AlertType;
  message: string;
  status: AlertStatus;
  lotId: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface InventoryLineView {
  ingredientId: string;
  ingredientName: string;
  baseUnit: BaseUnit;
  theoreticalQty: string;
  countedQty: string | null;
  difference: string | null;
  reason: string | null;
}

export interface InventoryView {
  id: string;
  label: string | null;
  status: InventoryStatus;
  createdBy: string;
  validatedBy: string | null;
  createdAt: string;
  validatedAt: string | null;
  linesCount: number;
  countedCount: number;
  discrepanciesCount: number;
}

export interface InventoryDetail extends InventoryView {
  lines: InventoryLineView[];
}

/** Ingredient avec ses lots, renvoye par GET /stock/ingredients/:id. */
export interface IngredientDetail extends IngredientView {
  lots: LotView[];
}

/** Ligne brute reconnue par l'OCR (ou saisie a la main) — brouillon revisable. */
export interface ScanExtractedLine {
  raw: string;
  name: string | null;
  quantity: number | null;
  unit: string | null;
  price: number | null;
}

/** Scan de facture / bon de livraison — miroir de ScanView (scans.service.ts). */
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
  createdAt: string;
  confirmedAt: string | null;
}

/* ------------------------------------------------------------------ libelles */

export const BASE_UNIT_LABELS: Record<BaseUnit, string> = {
  G: "g",
  ML: "mL",
  PIECE: "pièce",
};

/** Unite d'achat proposee dans les formulaires (jamais de conversion masse<->volume). */
export const ENTRY_UNITS: Record<BaseUnit, { value: string; factor: number; label: string }[]> = {
  G: [
    { value: "g", factor: 1, label: "g" },
    { value: "kg", factor: 1000, label: "kg" },
  ],
  ML: [
    { value: "ml", factor: 1, label: "mL" },
    { value: "L", factor: 1000, label: "L" },
  ],
  PIECE: [{ value: "piece", factor: 1, label: "pièce" }],
};

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
  ENTRY: "Entrée",
  EXIT: "Sortie",
  LOSS: "Perte",
  CORRECTION: "Correction",
};

export const MOVEMENT_DIRECTION_LABELS: Record<MovementDirection, string> = {
  INCREASE: "Hausse (+)",
  DECREASE: "Baisse (−)",
};

export const MOVEMENT_SOURCE_LABELS: Record<MovementSourceType, string> = {
  MANUAL: "Manuel",
  INVENTORY: "Inventaire",
  AI_SCAN: "Scan IA",
};

export const LOT_STATUS_LABELS: Record<LotStatus, string> = {
  ACTIVE: "Disponible",
  CONSUMED: "Épuisé",
  EXPIRED: "Périmé",
  DISCARDED: "Jeté",
};

export const ALERT_TYPE_LABELS: Record<AlertType, string> = {
  OUT_OF_STOCK: "Rupture",
  LOW_STOCK: "Stock bas",
  EXPIRY_SOON: "Péremption proche",
  EXPIRED: "Périmé",
};

export const ALERT_STATUS_LABELS: Record<AlertStatus, string> = {
  OPEN: "Ouverte",
  RESOLVED: "Résolue",
};

export const INVENTORY_STATUS_LABELS: Record<InventoryStatus, string> = {
  IN_PROGRESS: "En cours",
  VALIDATED: "Validé",
  CANCELLED: "Annulé",
};

export const SCAN_STATUS_LABELS: Record<ScanStatus, string> = {
  PENDING: "À confirmer",
  CONFIRMED: "Confirmé",
  REJECTED: "Rejeté",
  FAILED: "Échec OCR",
};

export const SCAN_DOCUMENT_TYPE_LABELS: Record<ScanDocumentType, string> = {
  INVOICE: "Facture",
  DELIVERY_NOTE: "Bon de livraison",
};

/** Tone du Badge selon le statut d'un scan. */
export function scanTone(status: ScanStatus): "success" | "warning" | "danger" | "neutral" {
  if (status === "CONFIRMED") return "success";
  if (status === "PENDING") return "warning";
  if (status === "FAILED") return "danger";
  return "neutral";
}

/** Tone du Badge selon le type de mouvement (texte + icone, pas seulement couleur). */
export function movementTone(type: MovementType): "success" | "warning" | "danger" | "info" {
  if (type === "ENTRY") return "success";
  if (type === "LOSS") return "danger";
  if (type === "CORRECTION") return "warning";
  return "info";
}

export function alertTone(type: AlertType): "danger" | "warning" {
  return type === "OUT_OF_STOCK" || type === "EXPIRED" ? "danger" : "warning";
}

export function lotTone(status: LotStatus): "success" | "warning" | "danger" | "neutral" {
  if (status === "ACTIVE") return "success";
  if (status === "EXPIRED") return "danger";
  if (status === "DISCARDED") return "neutral";
  return "warning";
}

/** Quantite signee d'un mouvement, pour afficher "+500 g" / "−200 g". */
export function signedQuantity(m: Pick<MovementView, "type" | "direction" | "quantity">): string {
  const negative = m.type === "EXIT" || m.type === "LOSS" || (m.type === "CORRECTION" && m.direction === "DECREASE");
  return `${negative ? "−" : "+"}${m.quantity}`;
}

/** Jours restants avant peremption (negatif = deja perime). */
export function daysToExpiry(expiryDate: string | null): number | null {
  if (!expiryDate) return null;
  const ms = new Date(expiryDate).getTime() - Date.now();
  return Math.ceil(ms / (24 * 60 * 60 * 1000));
}
