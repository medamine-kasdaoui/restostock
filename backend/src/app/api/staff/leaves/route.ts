import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { LeaveRequestDto, LeavesQueryDto } from '@/dto/staff.dto';
import { listLeaves, requestLeave } from '@/services/staff-leaves';

/** GET /api/staff/leaves — demandes de conge (STAFF_SELF : les miennes ; STAFF_READ : toute l'equipe). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  const query = await validateDto(LeavesQueryDto, queryToObject(req));
  return NextResponse.json(await listLeaves(auth, query), { status: 200 });
});

/** POST /api/staff/leaves — je demande un conge (STAFF_SELF). */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  const dto = await validateDto(LeaveRequestDto, await req.json());
  return NextResponse.json(await requestLeave(auth, dto, req), { status: 201 });
});
