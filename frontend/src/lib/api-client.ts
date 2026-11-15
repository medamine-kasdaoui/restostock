import { clearPrivateOfflineCache } from "@/lib/pwa-cache";
import { canQueuePath, clearOfflineScope, enqueueMutation, findPendingMutation, getOfflineScope, newIdempotencyKey, syncMutations, type OfflineMethod, type OfflineScope } from "@/lib/offline-outbox";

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
  options: { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown; offlineScope?: OfflineScope } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const mutation = method === "GET" ? null : method as OfflineMethod;
  const formBody = options.body instanceof FormData;
  const canQueue = mutation !== null && canQueuePath(path);
  const idempotencyKey = canQueue ? newIdempotencyKey() : null;
  if (canQueue) {
    const pending = await findPendingMutation({ path, method: mutation, body: options.body, scope: options.offlineScope });
    if (pending) {
      const scope = options.offlineScope ?? getOfflineScope();
      const synced = scope && navigator.onLine ? await syncMutations(scope) : 0;
      throw new ApiError(0, synced ? "QUEUED_SYNCED" : "QUEUED_OFFLINE",
        synced ? "Cette opération a été synchronisée. Actualisez les données de la page." : "Cette opération est déjà enregistrée dans la file hors ligne.");
    }
  }
  // Les lectures GET atteignent le Service Worker ; les écritures sans réseau sont gardées dans l'outbox.
  if (typeof navigator !== "undefined" && !navigator.onLine && method !== "GET") {
    if (canQueue && idempotencyKey) return await queueMutation<T>(path, mutation, idempotencyKey, options.body, options.offlineScope);
    throw new ApiError(0, "OFFLINE", OFFLINE_MESSAGE);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(options.body !== undefined && !formBody ? { "Content-Type": "application/json" } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: options.body === undefined ? undefined : formBody ? options.body as FormData : JSON.stringify(options.body),
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    if (canQueue && idempotencyKey) return await queueMutation<T>(path, mutation, idempotencyKey, options.body, options.offlineScope);
    throw new ApiError(0, "NETWORK", "Impossible de joindre le serveur. Vérifiez votre connexion internet.");
  }
  try {
    return await toResult<T>(res, path);
  } catch (error) {
    if (canQueue && idempotencyKey && error instanceof ApiError && error.status >= 500) {
      return await queueMutation<T>(path, mutation, idempotencyKey, options.body, options.offlineScope);
    }
    throw error;
  }
}

/** Meme contrat que api(), mais pour un televersement multipart (fichier + meta). */
export async function apiUpload<T = unknown>(path: string, formData: FormData): Promise<T> {
  if (canQueuePath(path)) {
    const pending = await findPendingMutation({ path, method: "POST", body: formData });
    if (pending) {
      const scope = getOfflineScope();
      const synced = scope && navigator.onLine ? await syncMutations(scope) : 0;
      throw new ApiError(0, synced ? "QUEUED_SYNCED" : "QUEUED_OFFLINE",
        synced ? "Cette opération a été synchronisée. Actualisez les données de la page." : "Cette opération est déjà enregistrée dans la file hors ligne.");
    }
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    if (canQueuePath(path)) return await queueMutation<T>(path, "POST", newIdempotencyKey(), formData);
    throw new ApiError(0, "OFFLINE", OFFLINE_MESSAGE);
  }
  const idempotencyKey = newIdempotencyKey();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: "POST",
      body: formData, // le navigateur pose lui-meme l'en-tete multipart avec la bonne limite.
      headers: { "Idempotency-Key": idempotencyKey },
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    if (canQueuePath(path)) return await queueMutation<T>(path, "POST", idempotencyKey, formData);
    throw new ApiError(0, "NETWORK", "Impossible de joindre le serveur. Vérifiez votre connexion internet.");
  }
  try { return await toResult<T>(res, path); }
  catch (error) {
    if (canQueuePath(path) && error instanceof ApiError && error.status >= 500) {
      return await queueMutation<T>(path, "POST", idempotencyKey, formData);
    }
    throw error;
  }
}

async function queueMutation<T>(path: string, method: OfflineMethod, key: string, body: unknown, scope?: OfflineScope): Promise<T> {
  try {
    const publicOrder = /^\/public\/menus\/[^/]+\/orders$/.test(path);
    if (publicOrder && !scope) throw new Error("Ouvrez le menu à nouveau avant de mettre la commande en attente.");
    await enqueueMutation({ path, method, key, body, scope });
    throw new ApiError(0, "QUEUED_OFFLINE", "Action conservée sur cet appareil. Elle sera synchronisée au retour du réseau.");
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, "OFFLINE_UNSUPPORTED", error instanceof Error ? error.message : OFFLINE_MESSAGE);
  }
}

async function toResult<T>(res: Response, path: string): Promise<T> {
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as
    | (T & { code?: string; message?: string; fields?: Record<string, string> })
    | null;

  if (!res.ok) {
    const code = data?.code ?? "ERROR";
    // Session expiree pendant l'utilisation : retour a la connexion (sauf pendant la connexion elle-meme).
    if (res.status === 401 && !/^\/auth\/(wallet\/)?login/.test(path) && code !== "INVALID_CREDENTIALS") {
      await clearPrivateOfflineCache();
      clearOfflineScope();
      // Rechargement complet volontaire : on ne garde rien de la session expiree.
      // Espace client vs app d'equipe : chacun retourne sur SA page de connexion.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(path.startsWith("/client/") ? "/client/connexion?expire=1" : "/connexion?expire=1");
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (code === "PASSWORD_CHANGE_REQUIRED") window.location.assign("/mot-de-passe");
    // Next renvoie 500 quand le backend est arrete : message plus parlant.
    const message = data?.message ?? defaultMessage(res.status);
    throw new ApiError(res.status, code, message, data?.fields ?? {});
  }
  return data as T;
}
