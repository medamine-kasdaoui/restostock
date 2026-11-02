import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { cancelLeave } from '@/services/staff-leaves';

/** POST /api/staff/leaves/:id/cancel — annule ma demande (ou n'importe laquelle pour le patron) (STAFF_SELF). */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  return NextResponse.json(await cancelLeave(auth, id, req), { status: 200 });
});
