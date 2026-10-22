import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireAuth } from '@/lib/guards';
import { me } from '@/services/auth';

/**
 * GET /api/auth/me — contexte de la personne connectee.
 * Autorise SANS organisation (le choix est une etape separee) et avec un
 * changement de mot de passe en attente.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  return NextResponse.json(await me(auth), { status: 200 });
});
