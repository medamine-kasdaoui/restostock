import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { CorrectTimeEntryDto } from '@/dto/staff.dto';
import { correctEntry } from '@/services/staff-time';

/** PATCH /api/staff/time/:id — correction d'un pointage avec raison obligatoire (STAFF_MANAGE). */
export const PATCH = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  const dto = await validateDto(CorrectTimeEntryDto, await req.json());
  return NextResponse.json(await correctEntry(auth, id, dto, req), { status: 200 });
});
