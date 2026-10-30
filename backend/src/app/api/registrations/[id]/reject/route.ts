import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { RejectRegistrationDto } from '@/dto/registration.dto';
import { decideRegistration } from '@/services/onboarding';

/** POST /api/registrations/:id/reject — decision du super administrateur (motif obligatoire). */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  const dto = await validateDto(RejectRegistrationDto, await req.json());
  return NextResponse.json(await decideRegistration(auth, id, 'reject', dto.reason, req));
});
