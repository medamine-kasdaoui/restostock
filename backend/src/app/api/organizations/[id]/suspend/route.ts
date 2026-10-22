import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { SuspendOrganizationDto } from '@/dto/suspend-organization.dto';
import { OrganizationStatus } from '@/models/organization';
import { setOrganizationStatus } from '@/services/organizations';

/**
 * POST /api/organizations/:id/suspend — suspension avec motif obligatoire.
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  const dto = await validateDto(SuspendOrganizationDto, await req.json());
  return NextResponse.json(
    await setOrganizationStatus(auth, id, OrganizationStatus.SUSPENDED, dto.reason, req),
    { status: 200 },
  );
});
