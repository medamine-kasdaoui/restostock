import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { retryRegistrationMail } from '@/services/onboarding';

/** POST /api/registration-mails/:id/retry — relance l'envoi d'un e-mail en echec. */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  return NextResponse.json(await retryRegistrationMail(id));
});
