/**
 * Appels a l'API depuis les COMPOSANTS CLIENT (formulaires, boutons).
 * Les URL /api/... sont relayees vers le backend Next.js par next.config.ts (rewrites).
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    /** Erreurs par champ renvoyees par la validation du serveur. */
    public readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const OFFLINE_MESSAGE = "Vous êtes hors ligne. Cette action nécessite une connexion internet.";

function defaultMessage(status: number): string {
  if (status === 403) return "Vous n'avez pas le droit d'effectuer cette action.";
  if (status === 404) return "Élément introuvable.";
  if (status === 429) return "Trop de requêtes. Patientez un instant puis réessayez.";
  if (status >= 500) return "Le serveur ne répond pas correctement. Réessayez dans quelques instants.";
  return "Une erreur est survenue.";
}

export async function api<T = unknown>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown } = {},
): Promise<T> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new ApiError(0, "OFFLINE", OFFLINE_MESSAGE);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      headers: options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Impossible de joindre le serveur. Vérifiez votre connexion internet.");
  }
  return toResult<T>(res, path);
}

/** Meme contrat que api(), mais pour un televersement multipart (fichier + meta). */
export async function apiUpload<T = unknown>(path: string, formData: FormData): Promise<T> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new ApiError(0, "OFFLINE", OFFLINE_MESSAGE);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: "POST",
      body: formData, // le navigateur pose lui-meme l'en-tete multipart avec la bonne limite.
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Impossible de joindre le serveur. Vérifiez votre connexion internet.");
  }
  return toResult<T>(res, path);
}

async function toResult<T>(res: Response, path: string): Promise<T> {
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as
    | (T & { code?: string; message?: string; fields?: Record<string, string> })
    | null;

  if (!res.ok) {
    const code = data?.code ?? "ERROR";
    // Session expiree pendant l'utilisation : retour a la connexion (sauf pendant la connexion elle-meme).
    if (res.status === 401 && !path.startsWith("/auth/login") && code !== "INVALID_CREDENTIALS") {
      // Rechargement complet volontaire : on ne garde rien de la session expiree.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/connexion?expire=1");
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (code === "PASSWORD_CHANGE_REQUIRED") window.location.assign("/mot-de-passe");
    // Next renvoie 500 quand le backend est arrete : message plus parlant.
    const message = data?.message ?? defaultMessage(res.status);
    throw new ApiError(res.status, code, message, data?.fields ?? {});
  }
  return data as T;
}
