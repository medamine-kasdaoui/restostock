import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { getLeaveImpact } from '@/services/staff-insights';

/** GET /api/staff/leaves/:id/impact — ce qui changerait si la demande etait validee (STAFF_MANAGE). Ne modifie rien. */
export const GET = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  return NextResponse.json(await getLeaveImpact(auth, id), { status: 200 });
});
