import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { LeaveStatus } from '@/lib/staff-core';
import { LeaveDecisionDto } from '@/dto/staff.dto';
import { decideLeave } from '@/services/staff-leaves';

/** POST /api/staff/leaves/:id/reject — refuse une demande (raison obligatoire) (STAFF_MANAGE). */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  const dto = await validateDto(LeaveDecisionDto, await req.json().catch(() => ({})));
  return NextResponse.json(await decideLeave(auth, id, LeaveStatus.REJECTED, dto, req), { status: 200 });
});
