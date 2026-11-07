import {NextResponse,type NextRequest} from 'next/server';
import {apiPublic} from '@/lib/api';
import {assertUuid} from '@/lib/guards';
import {publicLot} from '@/services/trace';

/** GET /api/public/trace/:id — historique d'un lot ouvert par son QR code (sans compte). */
export const GET=apiPublic(async(_req:NextRequest,ctx:{params:Promise<{id:string}>})=>NextResponse.json(await publicLot(assertUuid((await ctx.params).id))));
