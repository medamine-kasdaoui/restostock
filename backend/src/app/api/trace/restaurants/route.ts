import {api} from '@/lib/api';
import {NextResponse} from 'next/server';
import {requireOrganization} from '@/lib/guards';
import {listRestaurants} from '@/services/trace';

/** GET /api/trace/restaurants — restaurants destinataires possibles (compte MetaMask lie). */
export const GET=api(async req=>NextResponse.json(await listRestaurants(await requireOrganization(req))));
