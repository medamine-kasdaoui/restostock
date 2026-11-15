import {NextRequest,NextResponse} from 'next/server';
import {verify} from '@/lib/konnect';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){try{await verify(req.nextUrl.searchParams.get('payment_ref')||'');return NextResponse.json({received:true,message:'Vérification effectuée. Retournez dans Mes commandes pour consulter le règlement.'});}catch{return NextResponse.json({received:false,error:'Paiement non confirmé. Réessayer la vérification.'},{status:503});}}
