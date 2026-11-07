import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { assertUuid, requireClient } from '@/lib/guards';
import { markRead } from '@/services/notifications';

/**
 * POST /api/client/notifications/read — { ids?: string[] }.
 * Absent = tout le non-lu du compte ; sinon les identifiants donnes (un id
 * etranger rend 404, jamais 403 : on n'avoue pas l'existence d'autrui).
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireClient(req);
  const body = (await req.json().catch(() => ({}))) as { ids?: unknown };
  let ids: string[] | undefined;
  if (body?.ids !== undefined && body.ids !== null) {
    if (!Array.isArray(body.ids)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Requête invalide.', { ids: 'Liste d’identifiants invalide.' });
    }
    ids = body.ids.map((id) => assertUuid(String(id)));
  }
  return NextResponse.json(await markRead(auth, ids));
});
