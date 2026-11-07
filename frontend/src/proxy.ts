import { NextResponse, type NextRequest } from "next/server";

const COOKIE = process.env.SESSION_COOKIE_NAME ?? "rs_session";

/**
 * Proxy (anciennement "middleware" avant Next 16) : controle OPTIMISTE.
 * Il regarde seulement si un cookie de session existe, pour rediriger tout de
 * suite vers la connexion. Il ne verifie PAS que la session est valide : ce
 * travail est fait par le backend a chaque appel (la documentation Next
 * deconseille d'utiliser le proxy comme seule protection).
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has(COOKIE)) {
    const url = new URL("/connexion", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Pages connectees uniquement (l'API, les fichiers statiques et /connexion ne passent pas ici).
  matcher: [
    "/admin/:path*",
    "/accueil",
    "/compte",
    "/choisir-organisation",
    "/mot-de-passe",
    // Modules des coequipiers
    "/stock/:path*",
    "/production/:path*",
    "/commandes/:path*",
    "/marketplace/:path*",
    "/finance/:path*",
    "/personnel/:path*",
    "/tracabilite/:path*",
  ],
};
