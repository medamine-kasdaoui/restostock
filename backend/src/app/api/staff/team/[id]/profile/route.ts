import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { StaffProfileDto } from '@/dto/staff.dto';
import { saveProfile } from '@/services/staff';

/** PUT /api/staff/team/:id/profile — cree ou modifie la fiche d'un employe ; :id = affectation (STAFF_MANAGE). */
export const PUT = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  const dto = await validateDto(StaffProfileDto, await req.json());
  return NextResponse.json(await saveProfile(auth, id, dto, req), { status: 200 });
});
