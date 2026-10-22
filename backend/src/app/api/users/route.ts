import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { UsersQueryDto } from '@/dto/users-query.dto';
import { CreateEmployeeDto } from '@/dto/create-employee.dto';
import { createUser, listUsers } from '@/services/users';

/**
 * GET /api/users — comptes du restaurant actif (USERS_READ).
 * L'identifiant manipule est celui de l'affectation (membership).
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.USERS_READ);
  const query = await validateDto(UsersQueryDto, queryToObject(req));
  return NextResponse.json(await listUsers(auth, query), { status: 200 });
});

/**
 * POST /api/users — creation d'un compte employe (USERS_MANAGE).
 * Retourne 201 comme dans le backend NestJS.
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.USERS_MANAGE);
  const dto = await validateDto(CreateEmployeeDto, await req.json());
  return NextResponse.json(await createUser(auth, dto, req), { status: 201 });
});
