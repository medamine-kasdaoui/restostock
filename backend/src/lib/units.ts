/**
 * Unites de base du stock (RG-03) : masse en grammes, volume en millilitres,
 * denombre en pieces. Toute quantite metier est STOCKEE dans l'une de ces
 * unites ; les unites d'achat (kg, L, botte...) ne sont qu'un facteur de
 * conversion explicite a l'entree.
 *
 * Interdit par le cahier des charges : convertir automatiquement une masse en
 * un volume (1 kg de farine n'est pas 1 L). `convert()` leve si les unites
 * appartiennent a des familles differentes.
 */

export enum BaseUnit {
  /** Grammes. */
  G = 'G',
  /** Millilitres. */
  ML = 'ML',
  /** Pieces (botte, oeuf, bouteille...). */
  PIECE = 'PIECE',
}

export enum UnitFamily {
  MASS = 'MASS',
  VOLUME = 'VOLUME',
  COUNT = 'COUNT',
}

export const UNIT_FAMILY: Record<BaseUnit, UnitFamily> = {
  [BaseUnit.G]: UnitFamily.MASS,
  [BaseUnit.ML]: UnitFamily.VOLUME,
  [BaseUnit.PIECE]: UnitFamily.COUNT,
};

/**
 * Unites d'achat reconnues et leur facteur vers l'unite de base.
 * kg -> g : x1000 ; L -> mL : x1000 ; rien pour la piece.
 * Une famille sans facteur (masse <-> volume) n'est jamais convertie.
 */
export const PURCHASE_UNIT_FACTORS: Record<string, { unit: BaseUnit; factor: number }> = {
  g: { unit: BaseUnit.G, factor: 1 },
  kg: { unit: BaseUnit.G, factor: 1000 },
  mg: { unit: BaseUnit.G, factor: 0.001 },
  ml: { unit: BaseUnit.ML, factor: 1 },
  cl: { unit: BaseUnit.ML, factor: 10 },
  l: { unit: BaseUnit.ML, factor: 1000 },
  piece: { unit: BaseUnit.PIECE, factor: 1 },
};

/** Quantite convertie vers l'unite de base, ou null si l'unite est inconnue. */
export function toBaseUnit(quantity: number, purchaseUnit: string): { unit: BaseUnit; quantity: number } | null {
  // Normalise : casse, espaces, accents ("Pice" -> "piece") et points.
  const normalized = purchaseUnit
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\./g, '');
  const entry = PURCHASE_UNIT_FACTORS[normalized];
  if (!entry) return null;
  return { unit: entry.unit, quantity: quantity * entry.factor };
}

/**
 * Conversion dans une autre unite de la MEME famille uniquement.
 * Retourne null quand les familles different (masse <-> volume), jamais
 * d'approximation silencieuse.
 */
export function convert(quantity: number, from: BaseUnit, to: BaseUnit): number | null {
  if (UNIT_FAMILY[from] !== UNIT_FAMILY[to]) return null;
  if (from === to) return quantity;
  const scales: Record<BaseUnit, number> = { [BaseUnit.G]: 1, [BaseUnit.ML]: 1, [BaseUnit.PIECE]: 1 };
  return (quantity * scales[from]) / scales[to];
}

/** Libelles francais pour l'interface. */
export const BASE_UNIT_LABELS: Record<BaseUnit, string> = {
  [BaseUnit.G]: 'g',
  [BaseUnit.ML]: 'mL',
  [BaseUnit.PIECE]: 'pièce',
};
