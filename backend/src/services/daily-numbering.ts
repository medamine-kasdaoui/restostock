import type { Model } from 'mongoose';

/** Service commun de séquence atomique par restaurant et jour (commandes et file ont des compteurs séparés). */
export async function incrementDailyNumber(model: Model<any>, organizationId: string, businessDate: string): Promise<number> {
  const filter = { organizationId, businessDate };
  try {
    const counter = await model.findOneAndUpdate(
      filter,
      { $inc: { sequence: 1 }, $setOnInsert: filter },
      { upsert: true, returnDocument: 'after' },
    ).lean().exec() as { sequence: number } | null;
    if (!counter) throw new Error('Compteur journalier introuvable après incrément.');
    return counter.sequence;
  } catch (err) {
    // Deux premiers appels du jour : l'index unique départage les créations simultanées.
    if ((err as { code?: number }).code !== 11000) throw err;
    const counter = await model.findOneAndUpdate(filter, { $inc: { sequence: 1 } }, { returnDocument: 'after' })
      .lean().exec() as { sequence: number } | null;
    if (!counter) throw err;
    return counter.sequence;
  }
}

/** Jour civil du restaurant, même convention et même fuseau que les commandes. */
export function businessDateAt(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
