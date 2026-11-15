import {readState,mutate} from './store';
import type {State} from './finance';
export function config(){
 if(process.env.KONNECT_ENV==='production')throw Error('Paiements réels verrouillés : sécuriser les accès restaurant avant activation.');
 const key=process.env.KONNECT_API_KEY,wallet=process.env.KONNECT_WALLET_ID,origin=process.env.APP_URL;
 if(!key||!wallet||!origin)throw Error('Konnect non configuré : renseigner les identifiants sandbox et APP_URL côté serveur.');
 const url=new URL(origin);if(url.protocol!=='https:')throw Error('APP_URL doit être une adresse HTTPS publique pour recevoir la confirmation Konnect.');
 return {key,wallet,origin:url.origin,base:'https://api.sandbox.konnect.network/api/v2'};
}
async function api(path:string,body?:unknown){const c=config();const r=await fetch(c.base+path,{method:body?'POST':'GET',headers:{'x-api-key':c.key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Konnect indisponible ou identifiants invalides. Réessayer la vérification.');return r.json();}
export async function initiate(id:string,customerId:string){const c=config();let claimed=false;
 const s=await mutate(s=>{claimed=false;const o=s.orders?.find(o=>o.id===id&&o.customerId===customerId);if(!o||o.paymentMethod!=='konnect')throw Error('Commande non éligible');const e=s.entries.find(e=>e.id===id);if(!e||e.paid>0)throw Error('Commande déjà réglée ou partiellement réglée');if(o.konnect)return s;claimed=true;return {...s,orders:s.orders!.map(x=>x.id===id?{...x,konnect:{state:'creating' as const,wallet:c.wallet}}:x)};});
 const o=s.orders!.find(o=>o.id===id)!;if(!claimed){if(o.konnect?.url)return {payUrl:o.konnect.url};throw Error('Initialisation en cours ou résultat incertain. Ne pas recréer de paiement ; vérifier le tableau de bord Konnect.');}
 try{const d=await api('/payments/init-payment',{receiverWalletId:c.wallet,token:'TND',amount:o.total,type:'immediate',description:`RestoStock ${id}`,acceptedPaymentMethods:['bank_card','e-DINAR'],lifespan:60,checkoutForm:true,addPaymentFeesToAmount:false,orderId:id,webhook:c.origin+'/api/payments/konnect'});
 const url=new URL(d.payUrl);if(url.protocol!=='https:'||!(url.hostname==='konnect.network'||url.hostname.endsWith('.konnect.network'))||!/^[a-f0-9]{24}$/i.test(d.paymentRef))throw Error('Réponse Konnect invalide');
 await mutate(s=>({...s,orders:s.orders!.map(x=>x.id===id?{...x,konnect:{state:'ready',ref:d.paymentRef,url:url.href,wallet:c.wallet}}:x)}));return {payUrl:url.href};
 }catch{throw Error('Initialisation non confirmée. Vérifier Konnect avant toute nouvelle tentative pour éviter un double paiement.');}
}
export function reconcile(s:State,ref:string,p:{id?:string;_id?:string;status?:string;orderId?:string;token?:string;reachedAmount?:number;receiverWallet?:{id?:string;_id?:string}|string}){
 const o=s.orders?.find(o=>o.konnect?.ref===ref);if(!o)throw Error('Référence inconnue');
 const wallet=typeof p.receiverWallet==='string'?p.receiverWallet:p.receiverWallet?.id||p.receiverWallet?._id;
 if((p.id||p._id)!==ref||p.orderId!==o.id||p.token!=='TND'||wallet!==o.konnect!.wallet)throw Error('Paiement incohérent : vérification nécessaire');
 if(p.status!=='completed')return s;if(p.reachedAmount!==o.total)throw Error('Montant reçu différent du montant attendu');
 const e=s.entries.find(e=>e.id===o.id);if(!e||e.amount!==o.total)throw Error('Écriture financière incohérente');if(e.paid===e.amount)return s;if(e.paid!==0)throw Error('Règlement partiel à rapprocher');
 return {...s,entries:s.entries.map(e=>e.id===o.id?{...e,paid:o.total}:e),audit:[{id:crypto.randomUUID(),date:new Date().toISOString(),message:`Konnect sandbox confirmé : ${ref}`},...s.audit]};
}
export async function verify(ref:string){if(!/^[a-f0-9]{24}$/i.test(ref))throw Error('Référence invalide');const s=await readState();if(!s.orders?.some(o=>o.konnect?.ref===ref))throw Error('Référence inconnue');const d=await api('/payments/'+ref);return mutate(s=>reconcile(s,ref,d.payment));}
