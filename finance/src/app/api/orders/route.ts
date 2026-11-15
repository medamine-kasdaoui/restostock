import {allowedOrigin} from '@/lib/request-origin';
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {mutate,readState} from '@/lib/store';
import {createOrder,publicOrder} from '@/lib/commerce';
export const dynamic='force-dynamic';
const schema=z.object({requestId:z.string().uuid(),customerName:z.string().trim().min(2).max(80),service:z.enum(['pickup','onsite']),paymentMethod:z.enum(['cash','demo_card','konnect']),items:z.array(z.object({productId:z.string(),quantity:z.number().int().min(1).max(20)})).min(1).max(20)});
export async function GET(req:NextRequest){const customerId=req.cookies.get('restostock_customer')?.value;const s=await readState();return NextResponse.json({orders:customerId?(s.orders??[]).filter(o=>o.customerId===customerId).map(o=>publicOrder(s,o)):[]});}
export async function POST(req:NextRequest){if(!allowedOrigin(req.headers.get('origin'),req.nextUrl.href,process.env.APP_URL,process.env.NODE_ENV==='development'))return NextResponse.json({error:'Origine refusée'},{status:403});try{const input=schema.parse(await req.json());const customerId=req.cookies.get('restostock_customer')?.value||crypto.randomUUID();const s=await mutate(s=>createOrder(s,input,customerId));const o=s.orders!.find(o=>o.requestId===input.requestId&&o.customerId===customerId)!;const response=NextResponse.json({order:publicOrder(s,o)});response.cookies.set('restostock_customer',customerId,{httpOnly:true,sameSite:'strict',secure:req.nextUrl.protocol==='https:',path:'/',maxAge:60*60*24*30});return response;}catch(e){return NextResponse.json({error:e instanceof z.ZodError?'Vérifie ton nom et ton panier.':e instanceof Error?e.message:'Erreur de commande'},{status:400});}}
