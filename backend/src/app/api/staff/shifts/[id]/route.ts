import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { UpdateShiftDto } from '@/dto/staff.dto';
import { cancelShift, updateShift } from '@/services/staff-planning';

/** PATCH /api/staff/shifts/:id — modifie un service planifie (STAFF_MANAGE). */
export const PATCH = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  const dto = await validateDto(UpdateShiftDto, await req.json());
  return NextResponse.json(await updateShift(auth, id, dto, req), { status: 200 });
});

/** DELETE /api/staff/shifts/:id — annule un service (il reste dans l'historique, STAFF_MANAGE). */
export const DELETE = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  return NextResponse.json(await cancelShift(auth, id, req), { status: 200 });
});
