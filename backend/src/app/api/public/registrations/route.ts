import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { loadEnv } from '@/lib/env';
import { clientIp } from '@/lib/request-info';
import { rateLimit } from '@/lib/rate-limit';
import { validateDto } from '@/lib/validation';
import { CreateRegistrationDto } from '@/dto/registration.dto';
import { createRegistration } from '@/services/onboarding';

/**
 * POST /api/public/registrations — demande d'inscription (Restaurant ou Fournisseur).
 * Ne cree aucun compte : le super administrateur doit d'abord accepter, puis le paiement demo est valide.
 */
export const POST = apiPublic(async (req: NextRequest) => {
  rateLimit(`registration:${clientIp(req) ?? 'anonymous'}`, loadEnv().registrationsPerHour, 3_600_000);
  const dto = await validateDto(CreateRegistrationDto, await req.json());
  return NextResponse.json(await createRegistration(dto), { status: 202 });
});
