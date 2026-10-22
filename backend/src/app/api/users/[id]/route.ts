import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { UpdateEmployeeDto } from '@/dto/update-employee.dto';
import { getUser, updateUser } from '@/services/users';

/**
 * GET /api/users/:id — detail d'un compte (USERS_READ) + sessions actives.
 */
export const GET = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.USERS_READ);
  return NextResponse.json(await getUser(auth, id), { status: 200 });
});

/**
 * PATCH /api/users/:id — modification identite/role/delegations (USERS_MANAGE).
 */
export const PATCH = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.USERS_MANAGE);
  const dto = await validateDto(UpdateEmployeeDto, await req.json());
  return NextResponse.json(await updateUser(auth, id, dto, req), { status: 200 });
});
