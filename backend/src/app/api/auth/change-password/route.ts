import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireAuth } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { ChangePasswordDto } from '@/dto/change-password.dto';
import { changePassword } from '@/services/auth';

/**
 * POST /api/auth/change-password — changement du mot de passe propre.
 * Autorise SANS organisation et avec un changement en attente (c'est justement
 * le cas d'usage : on doit pouvoir changer un mot de passe impose).
 * Les autres sessions sont fermees (transaction).
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  const dto = await validateDto(ChangePasswordDto, await req.json());
  return NextResponse.json(await changePassword(auth, dto, req), { status: 200 });
});
