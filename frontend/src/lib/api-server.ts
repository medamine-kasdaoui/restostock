import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { MeResponse } from "./types";

/**
 * Appels a l'API depuis les COMPOSANTS SERVEUR.
 * "server-only" provoque une erreur de build si ce fichier est importe dans un
 * composant client : l'adresse interne du backend ne fuit jamais vers le navigateur.
 */
// Backend-next (routes API Next.js) : le serveur relaye /api/* vers ce port.
// Le backend NestJS d'origine (4000) a ete retire ; 4200 est la reference.
const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4200";

export class ServerApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call(path: string): Promise<Response> {
  // On transmet le cookie de session du visiteur : le backend sait ainsi qui demande.
  const cookieHeader = (await cookies()).toString();
  try {
    return await fetch(`${BACKEND_URL}/api${path}`, {
      headers: { cookie: cookieHeader, accept: "application/json" },
      cache: "no-store", // donnees personnelles : jamais de cache cote serveur
    });
  } catch {
    throw new ServerApiError(503, "BACKEND_UNREACHABLE", "Le serveur RestoStock est injoignable.");
  }
}

/**
 * GET authentifie. Gere les cas communs a toutes les pages :
 * 401 -> page de connexion ; mot de passe provisoire ou organisation non choisie -> page dediee.
 * Retourne null pour un 404 (la page affiche alors notFound()).
 */
export async function apiGet<T>(path: string): Promise<T | null> {
  const res = await call(path);
  if (res.ok) return (await res.json()) as T;
  const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
  if (res.status === 401) redirect("/connexion?expire=1");
  if (body?.code === "PASSWORD_CHANGE_REQUIRED") redirect("/mot-de-passe");
  if (body?.code === "ORGANIZATION_REQUIRED") redirect("/choisir-organisation");
  if (res.status === 404) return null;
  throw new ServerApiError(res.status, body?.code ?? "ERROR", body?.message ?? "Erreur inattendue du serveur.");
}

/**
 * Personne connectee, ou null. cache() de React : plusieurs composants de la
 * meme page peuvent l'appeler sans multiplier les requetes au backend.
 */
export const getMe = cache(async (): Promise<MeResponse | null> => {
  const jar = await cookies();
  if (!jar.has(process.env.SESSION_COOKIE_NAME ?? "rs_session")) return null;
  const res = await call("/auth/me");
  if (res.status === 401) return null;
  if (!res.ok) throw new ServerApiError(res.status, "ERROR", "Impossible de vérifier votre session.");
  return (await res.json()) as MeResponse;
});

/** Restaurant public courant (slug, nom, coordonnees) — source pour la navigation client. */
export interface PublicRestaurant {
  slug: string;
  name: string;
  address: string | null;
  phone: string | null;
}

export const getPublicRestaurant = cache(async (): Promise<PublicRestaurant | null> => {
  try {
    const res = await call("/public/restaurants");
    if (!res.ok) return null;
    const data = (await res.json()) as { items: PublicRestaurant[] };
    return data.items[0] ?? null;
  } catch {
    // Backend momentanement injoignable : les pages client affichent alors un
    // libelle neutre plutot qu'une erreur bloquante.
    return null;
  }
});

/** Exige une session valide et un contexte complet, sinon redirige au bon endroit. */
export async function requireMe(): Promise<MeResponse> {
  const me = await getMe();
  if (!me) redirect("/connexion");
  // Un compte client n'a aucun droit sur l'app d'equipe : retour espace client.
  if (me.user.accountType === "CLIENT") redirect("/client");
  if (me.user.mustChangePassword) redirect("/mot-de-passe");
  if (me.needsOrganizationChoice) redirect("/choisir-organisation");
  return me;
}

/**
 * Exige une session CLIENT (compte de la table users, accountType CLIENT).
 * Une session d'equipe est renvoyee vers son propre espace : les deux espaces
 * ne se melangent jamais.
 */
export async function requireClientMe(): Promise<MeResponse> {
  const me = await getMe();
  if (!me) redirect("/client/connexion");
  if (me.user.accountType !== "CLIENT") redirect("/connexion");
  return me;
}

/**
 * GET authentifie pour l'espace client : meme logique que apiGet mais les
 * redirections visent les pages client (jamais l'app d'equipe).
 */
export async function apiGetClient<T>(path: string): Promise<T | null> {
  const res = await call(path);
  if (res.ok) return (await res.json()) as T;
  const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
  if (res.status === 401) redirect("/client/connexion?expire=1");
  if (res.status === 403) redirect("/client/connexion");
  if (res.status === 404) return null;
  throw new ServerApiError(res.status, body?.code ?? "ERROR", body?.message ?? "Erreur inattendue du serveur.");
}

/** Premiere page apres connexion : l'accueil adapte au profil (equipe ou client). */
export function homeFor(me: MeResponse): string {
  if (me.user.accountType === "CLIENT") return "/client";
  if (me.user.mustChangePassword) return "/mot-de-passe";
  if (me.needsOrganizationChoice) return "/choisir-organisation";
  return "/accueil";
}
