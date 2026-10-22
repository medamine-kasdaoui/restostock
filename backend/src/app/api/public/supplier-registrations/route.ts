import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { clientIp } from '@/lib/request-info';
import { loadEnv } from '@/lib/env';
import { rateLimit } from '@/lib/rate-limit';
import { validateDto } from '@/lib/validation';
import { RegisterSupplierDto } from '@/dto/register-supplier.dto';
import { registerSupplier } from '@/services/organizations';

/**
 * POST /api/public/supplier-registrations — inscription publique d'un fournisseur (B2B-01).
 * Seule route publique qui cree un compte : limitee en nombre et sans aucune activation
 * (le fournisseur reste PENDING jusqu'a la revue de l'admin technique).
 */
export const POST = apiPublic(async (req: NextRequest) => {
  // Quelques inscriptions par heure et par IP : evite la creation de comptes en masse.
  rateLimit(`supplier-registration:${clientIp(req) ?? 'anonymous'}`, loadEnv().registrationsPerHour, 3_600_000);
  const dto = await validateDto(RegisterSupplierDto, await req.json());
  return NextResponse.json(await registerSupplier(dto, req), { status: 201 });
});
