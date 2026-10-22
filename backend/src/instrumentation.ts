/**
 * Point d'entree du serveur Next.js, execute UNE FOIS au demarrage (avant
 * toute route). On charge le polyfill `reflect-metadata` indispensable aux
 * decorateurs class-validator / class-transformer des DTOs (dans NestJS,
 * c'etait @nestjs/common qui l'importait implicitement).
 */
import 'reflect-metadata';

export async function register(): Promise<void> {
  // Rien d'autre a faire : le simple import ci-dessus suffit. Ce hook existe
  // pour que Next.js execute le fichier au démarrage du runtime serveur.
}
