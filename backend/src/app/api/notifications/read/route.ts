import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { assertUuid, requireStaff } from '@/lib/guards';
import { markRead } from '@/services/notifications';

/**
 * POST /api/notifications/read — { ids?: string[] }.
 * Absent = tout le non-lu du compte ; sinon les identifiants donnes (un id
 * etranger rend 404, jamais 403).
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireStaff(req);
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
