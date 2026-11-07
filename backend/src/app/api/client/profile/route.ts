import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireClient } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { UpdateProfileDto } from '@/dto/client.dto';
import { getProfile, updateProfile } from '@/services/clients';

/** GET /api/client/profile — coordonnees du client connecte. */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireClient(req);
  return NextResponse.json(await getProfile(auth));
});

/** PATCH /api/client/profile — nom, telephone, adresse (validation serveur). */
export const PATCH = api(async (req: NextRequest) => {
  const auth = await requireClient(req);
  const dto = await validateDto(UpdateProfileDto, await req.json());
  return NextResponse.json(await updateProfile(auth, dto));
});
