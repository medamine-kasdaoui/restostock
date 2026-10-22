/**
 * Limite de debit par IP, en memoire, par fenetre glissante de 60 s.
 * Equivalent local du Throttler global de NestJS (RATE_LIMIT_PER_MINUTE).
 * Les compteurs de connexion echouees, eux, sont en base (login-throttle.ts) :
 * ils survivent au redemarrage.
 */
import { AppError } from './errors';

const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs = 60_000): void {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    throw new AppError(429, 'RATE_LIMITED', 'Trop de requêtes. Réessayez dans une minute.');
  }
  hits.push(now);
  buckets.set(key, hits);
  // Nettoyage occasionnel pour ne pas grossir indefiniment en memoire.
  if (buckets.size > 10_000) {
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
    }
  }
}
