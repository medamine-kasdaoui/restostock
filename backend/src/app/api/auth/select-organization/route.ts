import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireAuth } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { SelectOrganizationDto } from '@/dto/select-organization.dto';
import { selectOrganization } from '@/services/auth';

/**
 * POST /api/auth/select-organization — choix explicite de l'organisation active
 * (quand la personne en a plusieurs). Autorise SANS organisation.
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  const dto = await validateDto(SelectOrganizationDto, await req.json());
  return NextResponse.json(await selectOrganization(auth, dto.membershipId, req), { status: 200 });
});
