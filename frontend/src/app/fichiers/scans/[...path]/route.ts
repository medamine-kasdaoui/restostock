import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { getMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";

/**
 * Restitution des documents téléversés (étape 6). Ce chemin est volontairement
 * hors /api : le rewrite de next.config.ts ne le touche pas, et chaque lecture
 * repasse par une vérification de session côté serveur.
 *
 * Règle d'isolation : une autre organisation (ou un document inexistant)
 * reçoit 404, jamais 403 — on ne confirme pas l'existence d'un fichier.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME = /^[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/i;
const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function notFound(): NextResponse {
  return new NextResponse(null, { status: 404 });
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  if (segments.length !== 2) return notFound();
  const [organizationId, name] = segments;
  // Regex strictes avant toute jointure de chemin : pas de traversal possible.
  if (!UUID.test(organizationId) || !NAME.test(name)) return notFound();

  let me;
  try {
    me = await getMe();
  } catch {
    return new NextResponse(null, { status: 503 });
  }
  if (!me) return new NextResponse(null, { status: 401 });
  if (me.user.organizationId !== organizationId || !can(me.user, Permission.STOCK_READ)) return notFound();

  const root = process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads");
  try {
    const bytes = await readFile(path.join(root, "scans", organizationId, name));
    const ext = (name.split(".").pop() ?? "jpg").toLowerCase();
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return notFound();
  }
}
