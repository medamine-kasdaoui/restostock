/**
 * Bilan de sante financiere : score deterministe (0-100) et detection d'anomalies.
 * Aucun appel reseau ni base de donnees ici, pour pouvoir le tester seul.
 * Tous les montants sont en unites mineures (millimes).
 */
import type { FinanceFlow } from './finance-core';

const DAY = 86_400_000;
const CANCELLED = new Set(['REJECTED', 'EXPIRED', 'CANCELLED_BEFORE_PREPARATION', 'CANCELLED_AFTER_PREPARATION']);

export type HealthRecord = { id: string; reference: string; label: string; party: string; amount: number; paid: number; kind: string; status: string; date: string };
export type HealthInput = {
  now: string;
  cash: number;
  receivable: number;
  payable: number;
  /** Ventes et pertes valorisees sur la meme fenetre de 90 jours. */
  sales: number;
  losses: number;
  missingLossCosts: number;
  refundable: number;
  /** Flux des 90 derniers jours au moins. */
  flows: FinanceFlow[];
  records: HealthRecord[];
};

export type FactorId = 'runway' | 'margin' | 'receivables' | 'payables' | 'trend' | 'losses';
export type Factor = { id: FactorId; label: string; weight: number; score: number | null; value: string; advice: string };
export type AnomalyType = 'UNUSUAL_AMOUNT' | 'DUPLICATE' | 'CASH_DAY' | 'OLD_RECEIVABLE' | 'OLD_PAYABLE' | 'CANCELLED_PAID';
export type Severity = 'high' | 'medium' | 'low';
export type Anomaly = { id: string; type: AnomalyType; severity: Severity; title: string; detail: string; amount: number; date: string; reference?: string };
export type Grade = 'EXCELLENT' | 'GOOD' | 'FRAGILE' | 'CRITICAL';
export type HealthResult = { score: number | null; grade: Grade | null; coverage: number; factors: Factor[]; anomalies: Anomaly[] };

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
/** Score lineaire : `bad` donne 0, `good` donne 100 (fonctionne dans les deux sens). */
const scale = (v: number, bad: number, good: number) => clamp(((v - bad) / (good - bad)) * 100);
const pct = (v: number) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(v * 100)} %`;
const num = (v: number, digits = 1) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits }).format(v);
const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);

function median(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Ecart robuste (z modifie d'Iglewicz-Hoaglin) : insensible aux valeurs extremes de l'historique. */
function robustZ(value: number, sample: number[]) {
  const med = median(sample);
  const mad = median(sample.map(v => Math.abs(v - med))) || Math.abs(med) * 0.1 || 1;
  return { med, z: (0.6745 * (value - med)) / mad };
}

export function gradeOf(score: number): Grade {
  return score >= 80 ? 'EXCELLENT' : score >= 60 ? 'GOOD' : score >= 40 ? 'FRAGILE' : 'CRITICAL';
}

function factors(input: HealthInput): Factor[] {
  const now = Date.parse(input.now);
  const within = (f: FinanceFlow, fromDays: number, toDays: number) => {
    const t = Date.parse(f.date);
    return t >= now - fromDays * DAY && t < now - toDays * DAY;
  };
  const last = input.flows.filter(f => within(f, 30, 0));
  const previous = input.flows.filter(f => within(f, 60, 30));
  const incoming = sum(last.map(f => Math.max(0, f.amount)));
  const outgoing = sum(last.map(f => Math.max(0, -f.amount)));
  const incomingBefore = sum(previous.map(f => Math.max(0, f.amount)));
  const cashOut = sum(last.filter(f => f.method === 'CASH').map(f => Math.max(0, -f.amount)));

  const runway: Factor = { id: 'runway', label: 'Autonomie de caisse', weight: 25, score: null, value: 'Aucune sortie en espèces', advice: 'Enregistrez les dépenses en espèces pour mesurer l’autonomie de la caisse.' };
  // Sans aucun flux, une caisse a zero signifie "pas encore utilisee", pas "en danger".
  if (input.cash <= 0 && input.flows.length) Object.assign(runway, { score: 0, value: 'Caisse vide ou négative', advice: 'Enregistrez un apport ou vérifiez le comptage : la caisse ne couvre aucune sortie.' });
  else if (cashOut > 0) {
    const days = input.cash / (cashOut / 30);
    Object.assign(runway, {
      score: scale(days, 3, 30),
      value: `${num(days, 0)} jour${days >= 2 ? 's' : ''} de sorties couvertes`,
      advice: days < 10 ? 'La caisse couvre peu de jours : reportez les achats non urgents ou encaissez les créances.' : 'La caisse couvre confortablement le rythme actuel des sorties.',
    });
  } else if (input.cash > 0) Object.assign(runway, { score: 100, value: 'Aucune sortie en espèces sur 30 jours' , advice: 'Aucune sortie en espèces récente : la caisse n’est pas sollicitée.' });

  const margin: Factor = { id: 'margin', label: 'Équilibre des flux', weight: 25, score: null, value: 'Aucun mouvement sur 30 jours', advice: 'Aucun encaissement ni décaissement récent.' };
  if (incoming > 0 || outgoing > 0) {
    const ratio = incoming > 0 ? (incoming - outgoing) / incoming : -1;
    Object.assign(margin, {
      score: scale(ratio, -0.15, 0.15),
      value: incoming > 0 ? `Flux net : ${pct(ratio)} des encaissements` : 'Sorties sans encaissement',
      advice: ratio < 0 ? 'Les sorties dépassent les entrées : examinez les plus grosses dépenses du mois.' : 'Les entrées couvrent les sorties sur les 30 derniers jours.',
    });
  }

  const receivables: Factor = { id: 'receivables', label: 'Créances clients', weight: 15, score: null, value: 'Aucune créance ni encaissement', advice: 'Rien à recouvrer pour le moment.' };
  if (input.receivable === 0) Object.assign(receivables, { score: 100, value: 'Aucune créance en attente', advice: 'Tous les clients ont réglé.' });
  else {
    const ratio = incoming > 0 ? input.receivable / incoming : Infinity;
    Object.assign(receivables, {
      score: scale(ratio, 1, 0.1),
      value: incoming > 0 ? `${pct(ratio)} des encaissements du mois` : 'Créances sans encaissement récent',
      advice: ratio > 0.4 ? 'Une part importante reste à encaisser : relancez les clients les plus anciens.' : 'Le niveau de créances reste maîtrisé.',
    });
  }

  const payables: Factor = { id: 'payables', label: 'Factures à régler', weight: 15, score: 100, value: 'Aucune facture en attente', advice: 'Aucun fournisseur ni dépense en attente de règlement.' };
  if (input.payable > 0) {
    const ratio = input.cash > 0 ? input.payable / input.cash : Infinity;
    Object.assign(payables, {
      score: scale(ratio, 2, 0.5),
      value: input.cash > 0 ? `${num(ratio)} × la caisse disponible` : 'Factures en attente sans caisse disponible',
      advice: ratio > 1 ? 'Les factures en attente dépassent la caisse : planifiez les règlements par priorité.' : 'La caisse couvre les factures en attente.',
    });
  }

  const trend: Factor = { id: 'trend', label: 'Tendance des encaissements', weight: 10, score: null, value: 'Historique insuffisant (60 jours)', advice: 'La tendance apparaîtra après deux mois d’activité.' };
  if (incomingBefore > 0) {
    const change = (incoming - incomingBefore) / incomingBefore;
    Object.assign(trend, {
      score: scale(change, -0.3, 0.1),
      value: `${change >= 0 ? '+' : ''}${pct(change)} vs les 30 jours précédents`,
      advice: change < -0.1 ? 'Les encaissements reculent : vérifiez la fréquentation et les commandes en attente.' : 'Les encaissements sont stables ou en hausse.',
    });
  }

  const losses: Factor = { id: 'losses', label: 'Pertes de stock', weight: 10, score: null, value: 'Aucune vente sur 90 jours', advice: 'Le ratio de pertes nécessite des ventes clôturées.' };
  if (input.sales > 0) {
    const ratio = input.losses / input.sales;
    Object.assign(losses, {
      score: scale(ratio, 0.08, 0.01),
      value: `${pct(ratio)} des ventes sur 90 jours`,
      advice: (ratio > 0.03 ? 'Les pertes pèsent sur les ventes : contrôlez les dates limites et les quantités commandées.' : 'Les pertes restent faibles.')
        + (input.missingLossCosts ? ` ${input.missingLossCosts} perte(s) sans coût de lot ne sont pas comptées.` : ''),
    });
  }

  return [runway, margin, receivables, payables, trend, losses];
}

function anomalies(input: HealthInput): Anomaly[] {
  const now = Date.parse(input.now);
  const age = (date: string) => Math.floor((now - Date.parse(date)) / DAY);
  const found: Anomaly[] = [];
  const recent = input.records.filter(r => age(r.date) <= 90);

  // 1. Montant inhabituel par type d'operation, compare aux 90 derniers jours.
  const titles: Record<string, string> = { EXPENSE: 'Dépense inhabituelle', SUPPLIER: 'Achat fournisseur inhabituel', CASH_OUT: 'Retrait de caisse inhabituel' };
  for (const kind of Object.keys(titles)) {
    const ofKind = recent.filter(r => r.kind === kind);
    for (const r of ofKind.filter(r => age(r.date) <= 30)) {
      const baseline = ofKind.filter(o => o.id !== r.id).map(o => o.amount);
      if (baseline.length < 5) continue;
      const { med, z } = robustZ(r.amount, baseline);
      if (z <= 3.5 || r.amount <= 2 * med) continue;
      const times = r.amount / med;
      found.push({ id: `unusual-${r.id}`, type: 'UNUSUAL_AMOUNT', severity: times >= 4 ? 'high' : 'medium', title: titles[kind], detail: `${r.label} · ${r.party} : ${num(times)} × le montant habituel.`, amount: r.amount, date: r.date, reference: r.reference });
    }
  }

  // 2. Doublon possible : meme tiers, meme montant, a 3 jours d'intervalle au plus.
  const bills = recent.filter(r => r.kind === 'SUPPLIER' || r.kind === 'EXPENSE').sort((a, b) => a.date.localeCompare(b.date));
  bills.forEach((r, i) => {
    if (age(r.date) > 30) return;
    const twin = bills.slice(0, i).find(o => o.amount === r.amount && o.party.trim().toLowerCase() === r.party.trim().toLowerCase() && Math.abs(Date.parse(r.date) - Date.parse(o.date)) <= 3 * DAY);
    if (!twin) return;
    const gap = Math.round(Math.abs(Date.parse(r.date) - Date.parse(twin.date)) / DAY);
    found.push({ id: `duplicate-${r.id}`, type: 'DUPLICATE', severity: 'medium', title: 'Doublon possible', detail: `${r.party} : même montant que ${twin.reference} ${gap ? `à ${gap} jour${gap > 1 ? 's' : ''} d’intervalle` : 'le même jour'}. Vérifiez qu’il ne s’agit pas d’une double saisie.`, amount: r.amount, date: r.date, reference: r.reference });
  });

  // 3. Journee de caisse anormale sur les 14 derniers jours.
  const daily = new Map<string, number>();
  for (const f of input.flows) {
    if (f.method !== 'CASH' || age(f.date) > 90) continue;
    const day = f.date.slice(0, 10);
    daily.set(day, (daily.get(day) ?? 0) + f.amount);
  }
  if (daily.size >= 20) {
    const typical = median([...daily.values()].map(Math.abs));
    for (const [day, net] of daily) {
      if (age(day + 'T12:00:00Z') > 14) continue;
      const { z } = robustZ(net, [...daily].filter(([d]) => d !== day).map(([, v]) => v));
      if (Math.abs(z) <= 3.5 || Math.abs(net) <= 2 * typical) continue;
      found.push(net < 0
        ? { id: `cash-${day}`, type: 'CASH_DAY', severity: 'medium', title: 'Sortie de caisse inhabituelle', detail: `Le solde net en espèces de la journée est très inférieur aux journées habituelles.`, amount: -net, date: day + 'T12:00:00.000Z' }
        : { id: `cash-${day}`, type: 'CASH_DAY', severity: 'low', title: 'Encaissement exceptionnel', detail: `La journée dépasse nettement les encaissements habituels en espèces : vérifiez le comptage.`, amount: net, date: day + 'T12:00:00.000Z' });
    }
  }

  // 4 et 5. Soldes anciens : creances clients et factures fournisseurs.
  for (const r of input.records) {
    const due = r.amount - r.paid, days = age(r.date);
    if (due <= 0 || days <= 30 || CANCELLED.has(r.status)) continue;
    if (r.kind === 'CLIENT' || r.kind === 'SUPPLIER_SALE') found.push({ id: `receivable-${r.id}`, type: 'OLD_RECEIVABLE', severity: days > 60 ? 'high' : 'medium', title: 'Créance ancienne', detail: `${r.label} · ${r.party} : impayé depuis ${days} jours.`, amount: due, date: r.date, reference: r.reference });
    if (r.kind === 'SUPPLIER' || r.kind === 'EXPENSE') found.push({ id: `payable-${r.id}`, type: 'OLD_PAYABLE', severity: days > 60 ? 'high' : 'medium', title: 'Facture en attente', detail: `${r.label} · ${r.party} : non réglée depuis ${days} jours.`, amount: due, date: r.date, reference: r.reference });
  }

  // 6. Argent encaisse sur des commandes annulees.
  if (input.refundable > 0) found.push({ id: 'cancelled-paid', type: 'CANCELLED_PAID', severity: 'medium', title: 'Encaissements sur commandes annulées', detail: 'Des commandes annulées ou refusées ont été réglées : vérifiez les remboursements.', amount: input.refundable, date: input.now });

  const rank: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  return found.sort((a, b) => rank[a.severity] - rank[b.severity] || b.amount - a.amount).slice(0, 30);
}

/** Jeu fictif pour la demonstration (?exemple=1) : rien n'est lu ni ecrit en base. */
export function exampleHealthInput(now: string, decimals = 3): HealthInput {
  const unit = 10 ** decimals, t = Date.parse(now);
  const ago = (days: number) => new Date(t - days * DAY).toISOString();
  const flows: FinanceFlow[] = [];
  for (let d = 1; d <= 90; d++) {
    const weekend = [5, 6].includes(new Date(t - d * DAY).getUTCDay());
    const sales = Math.round(((weekend ? 1250 : 820) + Math.sin(d * 1.7) * 90) * (d > 30 ? 1.12 : 1) * unit);
    flows.push({ id: `in-${d}`, date: ago(d), amount: sales, method: d % 4 ? 'CASH' : 'TRANSFER', label: 'Ventes du jour', source: 'EXAMPLE' });
    flows.push({ id: `out-${d}`, date: ago(d), amount: -Math.round((690 + Math.cos(d) * 70) * unit), method: 'CASH', label: 'Achats du jour', source: 'EXAMPLE' });
  }
  flows.push({ id: 'out-peak', date: ago(3), amount: -2900 * unit, method: 'CASH', label: 'Réparation chambre froide', source: 'EXAMPLE' });
  const record = (id: string, days: number, amount: number, label: string, party: string, kind: string, paid = amount, status = paid >= amount ? 'PAID' : 'DUE') =>
    ({ id, reference: `EX-${id.toUpperCase()}`, label, party, amount: amount * unit, paid: paid * unit, kind, status, date: ago(days) });
  const records = [
    ...[84, 71, 63, 52, 44, 37, 26, 18, 9].map((d, i) => record(`gaz${i}`, d, 115 + (i % 3) * 10, 'Bouteilles de gaz', 'Station Mornag', 'EXPENSE')),
    record('froid', 3, 780, 'Réparation chambre froide', 'Froid Service Nabeul', 'EXPENSE'),
    record('viande1', 12, 1460, 'Agneau et bœuf', 'Boucherie El Amen', 'SUPPLIER'),
    record('viande2', 10, 1460, 'Agneau et bœuf', 'Boucherie El Amen', 'SUPPLIER', 0),
    record('fromage', 48, 2350, 'Fromages et crème', 'Fromagerie du Cap Bon', 'SUPPLIER', 0),
    record('traiteur', 66, 1850, 'Commande traiteur mariage', 'Famille Ben Salah', 'CLIENT', 600, 'COMPLETED'),
  ];
  return { now, cash: 4150 * unit, receivable: 1950 * unit, payable: 5270 * unit, sales: 78500 * unit, losses: 2650 * unit, missingLossCosts: 2, refundable: 45 * unit, flows, records };
}

export function computeHealth(input: HealthInput): HealthResult {
  const list = factors(input);
  const scored = list.filter((f): f is Factor & { score: number } => f.score !== null);
  const coverage = sum(scored.map(f => f.weight));
  // Moins de la moitie du poids mesurable : pas de note globale, plutot qu'une note trompeuse.
  const score = coverage >= 50 ? clamp(sum(scored.map(f => f.score * f.weight)) / coverage) : null;
  return { score, grade: score === null ? null : gradeOf(score), coverage, factors: list, anomalies: anomalies(input) };
}
