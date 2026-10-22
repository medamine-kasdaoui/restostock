import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { AccountIdentityDto } from '@/dto/account-identity.dto';
import { addOwner } from '@/services/organizations';

/**
 * POST /api/organizations/:id/owners — ajout d'un compte principal
 * (patron pour un restaurant, fournisseur pour un fournisseur). 201.
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  const dto = await validateDto(AccountIdentityDto, await req.json());
  return NextResponse.json(await addOwner(auth, id, dto, req), { status: 201 });
});
