import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { OrganizationProfileDto } from '@/dto/organization-profile.dto';
import { getOrganization, updateOrganization } from '@/services/organizations';

/**
 * GET /api/organizations/:id — detail + comptes principaux (ORGANIZATIONS_MANAGE).
 * L'admin ne voit PAS la liste des employes internes.
 */
export const GET = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  return NextResponse.json(await getOrganization(auth, id), { status: 200 });
});

/**
 * PATCH /api/organizations/:id — modification du profil (ORGANIZATIONS_MANAGE).
 */
export const PATCH = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  const dto = await validateDto(OrganizationProfileDto, await req.json());
  return NextResponse.json(await updateOrganization(auth, id, dto, req), { status: 200 });
});
