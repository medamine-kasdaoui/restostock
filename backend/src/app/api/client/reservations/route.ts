import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireClient } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { CreateReservationDto, ReservationsQueryDto } from '@/dto/reservation.dto';
import { create, listMine } from '@/services/reservations';

/** GET /api/client/reservations?scope=upcoming|past|all — reservations du client connecte. */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireClient(req);
  const query = await validateDto(ReservationsQueryDto, Object.fromEntries(new URL(req.url).searchParams));
  return NextResponse.json(await listMine(auth, query));
});

/**
 * POST /api/client/reservations[?r=slug] — demande de reservation.
 * La capacite restante du creneau est recalculee par le serveur : le client
 * n'envoie ni tables ni disponibilite, seulement date/heure/couverts.
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireClient(req);
  const dto = await validateDto(CreateReservationDto, await req.json());
  const slug = new URL(req.url).searchParams.get('r');
  const created = await create(auth, dto, slug);
  return NextResponse.json(created, { status: 201 });
});
