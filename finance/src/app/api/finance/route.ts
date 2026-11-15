import {allowedOrigin} from '@/lib/request-origin';
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {readState,mutate} from '@/lib/store';
import {settle} from '@/lib/finance';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){try{return NextResponse.json({state:await readState(),storage:process.env.MONGODB_URI?'MongoDB':'Fichier local'});}catch{return NextResponse.json({error:'Impossible de lire les données.'},{status:500});}}
const entry=z.object({id:z.string().uuid(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),label:z.string().trim().min(2).max(160),party:z.string().trim().min(2).max(120),kind:z.enum(['client','supplier','expense']),amount:z.number().int().positive().max(1000000000),paid:z.number().int().nonnegative(),method:z.enum(['Espèces','Virement','Carte (test)']),category:z.string().max(60),reference:z.string().trim().min(2).max(80)}).refine(e=>e.paid<=e.amount,'Le paiement dépasse le montant dû.');
export async function POST(req:NextRequest){
 const origin=req.headers.get('origin');if(!allowedOrigin(origin,req.nextUrl.href,process.env.APP_URL,process.env.NODE_ENV==='development'))return NextResponse.json({error:'Origine refusée'},{status:403});
 try{const body=await req.json();let state;
 if(body.action==='settle'){const id=z.string().parse(body.id);state=await mutate(s=>settle(s,id));}
 else if(body.action==='add'){const e=entry.parse(body.entry);state=await mutate(s=>{if(s.entries.some(x=>x.id===e.id))return s;if(s.entries.some(x=>x.reference===e.reference))throw new Error('Cette référence existe déjà.');return {...s,entries:[e,...s.entries],audit:[{id:crypto.randomUUID(),date:new Date().toISOString(),message:`Opération créée : ${e.reference} — ${e.label}`},...s.audit]};});}
 else return NextResponse.json({error:'Action inconnue'},{status:400});
 return NextResponse.json({state});
 }catch(e){return NextResponse.json({error:e instanceof z.ZodError?'Vérifie les champs et les montants saisis.':e instanceof Error?e.message:'Erreur de traitement'},{status:400});}
}
