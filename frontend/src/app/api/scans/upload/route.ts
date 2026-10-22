import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { getMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";

/**
 * Relai de téléversement (étape 6) : le navigateur envoie la photo ici, jamais
 * directement au backend. Le serveur Next vérifie la session (cookie → /auth/me),
 * le droit stock.adjust, puis contrôle le CONTENU du fichier (octets magiques,
 * taille) avant de l'écrire sur disque. Le nom de fichier est généré par le
 * serveur : le nom fourni par le client est ignoré.
 *
 * Le chemin renvoyé (/fichiers/scans/...) est le seul format que le backend
 * accepte quand on crée le scan : le service OCR de l'étape 7 ne téléchargera
 * donc jamais une URL externe.
 */
const MAX_BYTES = 8 * 1024 * 1024; // 8 Mo : une photo de facture tient largement.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 30;

/** Limitation simple en memoire (fenetre glissante) : protege le disque du relai. */
const hits = new Map<string, number[]>();

function allow(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

/** Identification par les premiers octets : le type MIME annonce par le client n'est pas fiable. */
function detectImage(bytes: Uint8Array): "jpg" | "png" | "webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

const CONTENT_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

function error(status: number, code: string, message: string) {
  return NextResponse.json({ code, message }, { status });
}

function uploadRoot(): string {
  return process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads");
}

export async function POST(request: NextRequest) {
  let me;
  try {
    me = await getMe();
  } catch {
    return error(503, "BACKEND_UNREACHABLE", "Le serveur RestoStock est injoignable.");
  }
  const organizationId = me?.user.organizationId;
  if (!me || !organizationId) return error(401, "UNAUTHENTICATED", "Session expirée. Reconnectez-vous.");
  if (!can(me.user, Permission.STOCK_ADJUST)) {
    return error(403, "FORBIDDEN", "Vous n'avez pas le droit d'ajouter des documents de stock.");
  }
  if (!allow(organizationId)) {
    return error(429, "RATE_LIMITED", "Trop de téléversements. Patientez un instant puis réessayez.");
  }

  // Rejet avant lecture du corps quand la taille annoncée est deja hors limite.
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES + 1024 * 1024) {
    return error(413, "FILE_TOO_LARGE", "Le document dépasse 8 Mo.");
  }

  let file: File | null = null;
  try {
    const form = await request.formData();
    const candidate = form.get("file");
    file = candidate instanceof File ? candidate : null;
  } catch {
    return error(400, "BAD_REQUEST", "Requête de téléversement invalide.");
  }
  if (!file || file.size === 0) return error(400, "NO_FILE", "Aucun document reçu.");
  if (file.size > MAX_BYTES) {
    return error(413, "FILE_TOO_LARGE", "Le document dépasse 8 Mo. Prenez une photo plus courte.");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectImage(bytes);
  if (!kind) {
    return error(415, "UNSUPPORTED_TYPE", "Format non pris en charge : utilisez une photo JPEG, PNG ou WEBP.");
  }

  // Organisation dans le chemin : l'isolation se joue aussi sur le disque.
  const name = `${randomUUID()}.${kind}`;
  const dir = path.join(uploadRoot(), "scans", organizationId);
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, name), bytes);
  } catch {
    return error(500, "STORAGE_FAILED", "Enregistrement du document impossible. Réessayez.");
  }

  return NextResponse.json({
    documentUrl: `/fichiers/scans/${organizationId}/${name}`,
    contentType: CONTENT_TYPES[kind],
    size: bytes.length,
  });
}
