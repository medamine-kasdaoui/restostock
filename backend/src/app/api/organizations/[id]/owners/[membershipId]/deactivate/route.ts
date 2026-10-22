import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { MembershipStatus } from '@/models/membership';
import { setOwnerStatus } from '@/services/organizations';

/**
 * POST /api/organizations/:id/owners/:membershipId/deactivate — suspension
 * d'un compte principal (refuse si c'est le dernier actif : LAST_OWNER).
 */
export const POST = api(
  async (req: NextRequest, ctx: { params: Promise<{ id: string; membershipId: string }> }) => {
    const { id, membershipId } = await ctx.params;
    assertUuid(id);
    assertUuid(membershipId);
    const auth = await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
    return NextResponse.json(
      await setOwnerStatus(auth, id, membershipId, MembershipStatus.SUSPENDED, req),
      { status: 200 },
    );
  },
);
