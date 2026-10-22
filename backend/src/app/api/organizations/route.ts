import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { OrganizationsQueryDto } from '@/dto/organizations-query.dto';
import { CreateOrganizationDto } from '@/dto/create-organization.dto';
import { createOrganization, listOrganizations } from '@/services/organizations';

/**
 * GET /api/organizations — liste des organisations (ORGANIZATIONS_MANAGE,
 * que seul l'admin technique possede).
 */
export const GET = api(async (req: NextRequest) => {
  await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  const query = await validateDto(OrganizationsQueryDto, queryToObject(req));
  return NextResponse.json(await listOrganizations(query), { status: 200 });
});

/**
 * POST /api/organizations — creation d'une organisation + compte principal (201).
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  const dto = await validateDto(CreateOrganizationDto, await req.json());
  return NextResponse.json(await createOrganization(auth, dto, req), { status: 201 });
});
