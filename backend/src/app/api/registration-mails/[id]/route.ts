import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { readRegistrationMail } from '@/services/onboarding';

/** GET /api/registration-mails/:id — contenu dechiffre, uniquement en MAIL_MODE=demo. */
export const GET = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  return NextResponse.json(await readRegistrationMail(id));
});
