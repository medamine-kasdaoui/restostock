import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { BulkShiftsDto } from '@/dto/staff.dto';
import { bulkCreateShifts } from '@/services/staff-planning';

/** POST /api/staff/shifts/bulk — applique une proposition de planning (STAFF_MANAGE). */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  const dto = await validateDto(BulkShiftsDto, await req.json());
  return NextResponse.json(await bulkCreateShifts(auth, dto, req), { status: 200 });
});
