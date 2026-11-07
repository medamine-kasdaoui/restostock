import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { availability, resolveRestaurant } from '@/services/reservations';

/**
 * GET /api/public/restaurants/:slug/availability?date=AAAA-MM-JJ
 * Creneaux proposes et COUVERTS RESTANTS, recalcules cote serveur a partir des
 * tables actives et des reservations existantes. Aucune valeur n'est recue par
 * le client : ce reponse est la seule source de verite affichee au formulaire.
 */
export const GET = apiPublic(async (req: NextRequest, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const date = new URL(req.url).searchParams.get('date') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError(400, 'INVALID_DATE', 'Paramètre date manquant ou invalide (AAAA-MM-JJ).');
  const restaurant = await resolveRestaurant(slug);
  return NextResponse.json(await availability(restaurant._id, date));
});
