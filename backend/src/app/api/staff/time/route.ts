import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { RangeQueryDto } from '@/dto/staff.dto';
import { listEntries } from '@/services/staff-time';

/** GET /api/staff/time?from&to — pointages d'une periode (STAFF_SELF : les miens ; STAFF_READ : toute l'equipe). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  const query = await validateDto(RangeQueryDto, queryToObject(req));
  return NextResponse.json(await listEntries(auth, query), { status: 200 });
});
