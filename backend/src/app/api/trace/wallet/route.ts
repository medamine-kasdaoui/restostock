import {api} from '@/lib/api';
import {NextResponse} from 'next/server';
import {requireOrganization} from '@/lib/guards';
import {getWallet,linkWallet} from '@/services/trace';

/** GET /api/trace/wallet?address=0x... — compte lie et message a signer pour cette adresse. */
export const GET=api(async req=>NextResponse.json(await getWallet(await requireOrganization(req),req.nextUrl.searchParams.get('address'))));
/** POST /api/trace/wallet { address, signature } — lie le compte MetaMask a l'organisation. */
export const POST=api(async req=>NextResponse.json(await linkWallet(await requireOrganization(req),(await req.json().catch(()=>({}))) as Record<string,unknown>)));
