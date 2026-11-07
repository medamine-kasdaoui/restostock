import {NextResponse,type NextRequest} from 'next/server';
import {api} from '@/lib/api';
import {requireAuth} from '@/lib/guards';
import {getMyWallet,linkMyWallet,unlinkMyWallet} from '@/services/wallet-auth';

/** Compte MetaMask de connexion de l'utilisateur connecte. */
export const GET=api(async req=>NextResponse.json(await getMyWallet(await requireAuth(req))));
/** POST { address, nonce, signature } — lie le compte apres signature du challenge LINK. */
export const POST=api(async(req:NextRequest)=>NextResponse.json(await linkMyWallet(await requireAuth(req),(await req.json().catch(()=>({}))) as Record<string,unknown>)));
export const DELETE=api(async req=>NextResponse.json(await unlinkMyWallet(await requireAuth(req))));
