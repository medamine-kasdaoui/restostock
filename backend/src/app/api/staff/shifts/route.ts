import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { CreateShiftDto, RangeQueryDto } from '@/dto/staff.dto';
import { createShift, listShifts } from '@/services/staff-planning';

/**
 * GET /api/staff/shifts?from&to — planning d'une periode (STAFF_SELF).
 * Sans STAFF_READ, le serveur ne renvoie QUE les services de la personne connectee.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  const query = await validateDto(RangeQueryDto, queryToObject(req));
  return NextResponse.json(await listShifts(auth, query), { status: 200 });
});

/** POST /api/staff/shifts — planifie un service (STAFF_MANAGE). */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  const dto = await validateDto(CreateShiftDto, await req.json());
  return NextResponse.json(await createShift(auth, dto, req), { status: 201 });
});
