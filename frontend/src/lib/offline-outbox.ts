import { clearPrivateOfflineCache } from "@/lib/pwa-cache";

export type OfflineScope = { userId: string; organizationId: string };
export type OfflineMethod = "POST" | "PUT" | "PATCH" | "DELETE";
type StoredPart = { name: string; value: string | Blob; filename?: string };
type StoredBody = { kind: "json"; value: unknown } | { kind: "form"; parts: StoredPart[] };
export type OfflineMutation = {
  id: string;
  key: string;
  userId: string;
  organizationId: string;
  path: string;
  method: OfflineMethod;
  body: StoredBody;
  signature: string;
  createdAt: number;
  state: "PENDING" | "SYNCING" | "REVIEW";
  message?: string;
};

const DATABASE = "restostock-offline-v1";
const STORE = "mutations";
const SCOPE_KEY = "restostock:offline-scope";
const QUEUE_EVENT = "restostock:offline-queue-change";
const SYNC_EVENT = "restostock:offline-sync-complete";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Stockage hors ligne indisponible."));
  });
}

function notify(name = QUEUE_EVENT) {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(name));
}

function scopeId(scope: OfflineScope) {
  return `${scope.userId}:${scope.organizationId}`;
}

export function setOfflineScope(scope: OfflineScope) {
  if (typeof sessionStorage !== "undefined") sessionStorage.setItem(SCOPE_KEY, JSON.stringify(scope));
}

export function getOfflineScope(): OfflineScope | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(SCOPE_KEY) ?? "null") as Partial<OfflineScope> | null;
    return value && typeof value.userId === "string" && typeof value.organizationId === "string"
      ? { userId: value.userId, organizationId: value.organizationId }
      : null;
  } catch { return null; }
}

export function clearOfflineScope() {
  if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(SCOPE_KEY);
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function canQueuePath(path: string): boolean {
  // Questions a l'IA : lectures en POST, sans interet si elles sont rejouees plus tard.
  if (/^\/finance\/(assistant|health|forecast|taxes\/explain)(?:[/?]|$)/.test(path)) return false;
  return /^\/(stock|production|orders|marketplace|finance|organizations|users|settings)(?:\/|$)/.test(path)
    || /^\/public\/menus\/[^/]+\/orders$/.test(path);
}

export function getPublicMenuOfflineScope(slug: string): OfflineScope {
  const deviceKey = "restostock:public-offline-device";
  let deviceId = localStorage.getItem(deviceKey);
  if (!deviceId) {
    deviceId = newIdempotencyKey();
    localStorage.setItem(deviceKey, deviceId);
  }
  return { userId: `public:${deviceId}`, organizationId: `menu:${slug}` };
}

export function getPublicMenuOrderKey(slug: string): string {
  const key = `restostock:public-order-key:${slug}`;
  let value = localStorage.getItem(key);
  if (!value) {
    value = newIdempotencyKey();
    localStorage.setItem(key, value);
  }
  return value;
}

export function clearPublicMenuOrderKey(slug: string, key: string) {
  const storageKey = `restostock:public-order-key:${slug}`;
  if (localStorage.getItem(storageKey) === key) localStorage.removeItem(storageKey);
}

function clearPublicOrderKey(record: OfflineMutation) {
  const match = record.path.match(/^\/public\/menus\/([^/]+)\/orders$/);
  if (!match || record.body.kind !== "json" || typeof record.body.value !== "object" || !record.body.value) return;
  const slug = decodeURIComponent(match[1]);
  const bodyKey = (record.body.value as { idempotencyKey?: unknown }).idempotencyKey;
  if (typeof bodyKey === "string") clearPublicMenuOrderKey(slug, bodyKey);
}

function containsCredential(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, nested]) =>
    /password|secret|api.?key|access.?token|refresh.?token/i.test(key) || containsCredential(nested));
}

function serializeBody(body: unknown): StoredBody {
  if (body instanceof FormData) {
    const parts: StoredPart[] = [];
    let totalBytes = 0;
    for (const [name, value] of body.entries()) {
      if (value instanceof File) {
        totalBytes += value.size;
        parts.push({ name, value, filename: value.name });
      } else {
        totalBytes += value.length * 2;
        parts.push({ name, value });
      }
    }
    if (totalBytes > 15 * 1024 * 1024) throw new Error("Ce fichier dépasse la limite de conservation hors ligne (15 Mo).");
    return { kind: "form", parts };
  }
  if (containsCredential(body)) throw new Error("Cette opération contient un secret et ne peut pas être conservée hors ligne.");
  return { kind: "json", value: body };
}

function requestSignature(method: OfflineMethod, path: string, storedBody: StoredBody): string {
  const value = storedBody.kind === "json"
    ? storedBody.value
    : storedBody.parts.map(part => [part.name, part.filename, part.value instanceof Blob ? [part.value.size, part.value.type] : part.value]);
  return `${method}\n${path}\n${JSON.stringify(value)}`;
}

export function restoreBody(body: StoredBody): unknown {
  if (body.kind === "json") return body.value;
  const form = new FormData();
  for (const part of body.parts) {
    if (part.value instanceof Blob) form.append(part.name, part.value, part.filename);
    else form.append(part.name, part.value);
  }
  return form;
}

export async function enqueueMutation(input: {
  key: string; path: string; method: OfflineMethod; body: unknown; scope?: OfflineScope | null;
}): Promise<OfflineMutation> {
  const scope = input.scope ?? getOfflineScope();
  if (!scope || !canQueuePath(input.path)) throw new Error("Cette action ne peut pas être mise en attente hors ligne.");
  const storedBody = serializeBody(input.body);
  const signature = requestSignature(input.method, input.path, storedBody);
  const db = await openDatabase();
  const readTransaction = db.transaction(STORE, "readonly");
  const readDone = transactionDone(readTransaction);
  const all = await requestResult(readTransaction.objectStore(STORE).getAll()) as OfflineMutation[];
  await readDone;
  const existing = all.find(item => item.userId === scope.userId && item.organizationId === scope.organizationId && item.signature === signature);
  if (existing) {
    db.close();
    return existing;
  }
  const record: OfflineMutation = {
    id: `${scopeId(scope)}:${input.key}`,
    key: input.key,
    userId: scope.userId,
    organizationId: scope.organizationId,
    path: input.path,
    method: input.method,
    body: storedBody,
    signature,
    createdAt: Date.now(),
    state: "PENDING",
  };
  const transaction = db.transaction(STORE, "readwrite");
  const done = transactionDone(transaction);
  transaction.objectStore(STORE).put(record);
  await done;
  db.close();
  notify();
  return record;
}

export async function findPendingMutation(input: {
  path: string; method: OfflineMethod; body: unknown; scope?: OfflineScope | null;
}): Promise<OfflineMutation | null> {
  const scope = input.scope ?? getOfflineScope();
  if (!scope) return null;
  let signature: string;
  try { signature = requestSignature(input.method, input.path, serializeBody(input.body)); }
  catch { return null; }
  try { return (await listMutations(scope)).find(item => item.signature === signature) ?? null; }
  catch { return null; }
}

export async function listMutations(scope?: OfflineScope | null): Promise<OfflineMutation[]> {
  const db = await openDatabase();
  const transaction = db.transaction(STORE, "readonly");
  const done = transactionDone(transaction);
  const records = await requestResult(transaction.objectStore(STORE).getAll()) as OfflineMutation[];
  await done;
  db.close();
  return records
    .filter(item => !scope || (item.userId === scope.userId && item.organizationId === scope.organizationId))
    .sort((a, b) => a.createdAt - b.createdAt);
}

async function saveMutation(record: OfflineMutation) {
  const db = await openDatabase();
  const transaction = db.transaction(STORE, "readwrite");
  const done = transactionDone(transaction);
  transaction.objectStore(STORE).put(record);
  await done;
  db.close();
  notify();
}

export async function removeMutation(id: string) {
  const db = await openDatabase();
  const readTransaction = db.transaction(STORE, "readonly");
  const readDone = transactionDone(readTransaction);
  const record = await requestResult(readTransaction.objectStore(STORE).get(id)) as OfflineMutation | undefined;
  await readDone;
  const transaction = db.transaction(STORE, "readwrite");
  const done = transactionDone(transaction);
  transaction.objectStore(STORE).delete(id);
  await done;
  db.close();
  if (record) clearPublicOrderKey(record);
  notify();
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error("Écriture hors ligne annulée."));
  });
}

let syncTask: Promise<number> | null = null;

export function syncMutations(scope: OfflineScope): Promise<number> {
  if (syncTask) return syncTask;
  syncTask = performSync(scope).finally(() => { syncTask = null; });
  return syncTask;
}

async function performSync(scope: OfflineScope): Promise<number> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return 0;
  const records = await listMutations(scope);
  let synced = 0;
  for (const record of records) {
    if (record.state === "REVIEW") continue;
    if (!navigator.onLine) break;
    await saveMutation({ ...record, state: "SYNCING", message: undefined });
    try {
      const body = restoreBody(record.body);
      const response = await fetch(`/api${record.path}`, {
        method: record.method,
        headers: {
          "Idempotency-Key": record.key,
          ...(body instanceof FormData ? {} : body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json().catch(() => null) as { code?: string; message?: string } | null;
      if (response.ok || result?.code === "IDEMPOTENCY_REPLAYED") {
        if (/^\/public\/menus\/([^/]+)\/orders$/.test(record.path) && response.ok) {
          const slug = decodeURIComponent(record.path.match(/^\/public\/menus\/([^/]+)\/orders$/)?.[1] ?? "");
          const trackingUrl = (result as { trackingUrl?: unknown } | null)?.trackingUrl;
          if (typeof trackingUrl === "string") sessionStorage.setItem(`restostock:public-tracking:${slug}`, trackingUrl);
        }
        clearPublicOrderKey(record);
        await removeMutation(record.id);
        synced++;
        continue;
      }
      const message = result?.message ?? `Le serveur a refusé l’opération (${response.status}).`;
      if (response.status === 401) {
        await saveMutation({ ...record, state: "PENDING", message: "Reconnectez-vous avec le même compte et la même organisation pour synchroniser." });
        await clearPrivateOfflineCache();
        clearOfflineScope();
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/connexion?expire=1");
      } else if (response.status >= 500) await saveMutation({ ...record, state: "PENDING", message });
      else await saveMutation({ ...record, state: "REVIEW", message });
      break;
    } catch {
      await saveMutation({ ...record, state: "PENDING", message: "La connexion a été interrompue pendant la synchronisation." });
      break;
    }
  }
  if (synced) notify(SYNC_EVENT);
  return synced;
}

export const OFFLINE_QUEUE_EVENT = QUEUE_EVENT;
export const OFFLINE_SYNC_EVENT = SYNC_EVENT;
