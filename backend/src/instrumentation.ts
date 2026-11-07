/**
 * Point d'entree du serveur Next.js, execute UNE FOIS au demarrage (avant
 * toute route). On charge le polyfill `reflect-metadata` indispensable aux
 * decorateurs class-validator / class-transformer des DTOs (dans NestJS,
 * c'etait @nestjs/common qui l'importait implicitement).
 */
import 'reflect-metadata';

export async function register(): Promise<void> {
  // Rappels de pointage : verification chaque minute, seulement cote Node (pas en Edge).
  // CLOCK_IN_REMINDERS=false les coupe (ex. plusieurs serveurs : un seul suffit).
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.CLOCK_IN_REMINDERS === 'false') return;
  const g = globalThis as { __clockInReminders?: NodeJS.Timeout };
  if (g.__clockInReminders) return; // rechargement a chaud en developpement : un seul minuteur
  const { sendClockInReminders } = await import('./services/staff-reminders');
  let running = false;
  g.__clockInReminders = setInterval(() => {
    if (running) return;
    running = true;
    sendClockInReminders()
      .catch((e) => console.error('[rappels] echec :', (e as Error).message))
      .finally(() => { running = false; });
  }, 60_000);
}
