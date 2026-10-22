import { loadEnv } from '../lib/env';
import { AppError } from '../lib/errors';
import { LoginAttemptModel } from '../models/login-attempt';

/**
 * Limite des tentatives de connexion (NFR-05). Les compteurs sont en base, donc
 * ils survivent a un redemarrage du serveur, contrairement a un compteur en memoire.
 * Deux limites : par e-mail (protege un compte cible) et par IP (protege contre
 * quelqu'un qui essaie beaucoup de comptes differents).
 * Port fidele de backend/src/auth/login-throttle.service.ts.
 */
export async function assertLoginAllowed(email: string, ip: string | null): Promise<void> {
  const cfg = loadEnv().login;
  const since = new Date(Date.now() - cfg.windowMinutes * 60_000);
  const byEmail = await LoginAttemptModel.countDocuments({ email, success: false, createdAt: { $gte: since } });
  const byIp = ip ? await LoginAttemptModel.countDocuments({ ip, success: false, createdAt: { $gte: since } }) : 0;
  if (byEmail >= cfg.maxFailuresPerEmail || byIp >= cfg.maxFailuresPerIp) {
    throw new AppError(
      429,
      'TOO_MANY_ATTEMPTS',
      `Trop de tentatives échouées. Réessayez dans ${cfg.windowMinutes} minutes.`,
    );
  }
}

export async function recordLoginAttempt(email: string, userId: string | null, ip: string | null, success: boolean): Promise<void> {
  await LoginAttemptModel.create({ email: email.slice(0, 160), userId, ip, success });
}
