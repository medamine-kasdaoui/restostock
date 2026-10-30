"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import { api,ApiError } from "@/lib/api-client";
import { Button,buttonClass } from "@/components/ui/Button";
import { Alert } from "@/components/ui/States";
import { Icon } from "@/components/ui/Icon";
type Details={status:string;organizationName?:string;message?:string;expiresAt?:string};
export function DemoPayment({token}:{token:string}){
  const [data,setData]=useState<Details|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{let active=true;api<Details>(`/public/demo-payments/${token}`).then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(e instanceof ApiError?e.message:'Lien indisponible.')});return()=>{active=false}},[token]);
  async function pay(outcome:'success'|'failed'){setBusy(true);setError('');setNotice('');try{const res=await api<Details>(`/public/demo-payments/${token}`,{method:'POST',body:{outcome}});setData(d=>({...d,...res}));setNotice(res.message??'');}catch(e){setError(e instanceof ApiError?e.message:'Validation impossible.')}finally{setBusy(false)}}
  return <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-8">{error&&<Alert tone="error">{error}</Alert>}{!data&&!error&&<p role="status" className="text-sm text-slate-600">Vérification de votre lien…</p>}
    {data?.status==='ACTIVE'?<div className="space-y-4 text-center"><Icon name="check" className="mx-auto h-12 w-12 rounded-full bg-brand-50 p-2 text-brand-700"/><h2 className="text-xl font-semibold">Votre espace est activé</h2><p className="text-sm leading-relaxed text-slate-600">Le paiement de démonstration est validé. Consultez votre e-mail pour retrouver votre mot de passe provisoire, puis choisissez un nouveau mot de passe à votre première connexion. Vérifiez aussi vos courriers indésirables.</p><Link href="/connexion" className={buttonClass()}>Me connecter</Link></div>:data&&<><div><span className="rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">Paiement de démonstration</span><h2 className="mt-4 break-words text-xl font-semibold">{data.organizationName}</h2><p className="mt-2 text-sm text-slate-600">Votre inscription a été acceptée. Validez cette étape pour recevoir vos accès.</p></div><div className="flex items-center justify-between rounded-lg bg-slate-50 p-4"><span className="text-sm text-slate-600">Montant réellement débité</span><strong className="text-xl">0 DT</strong></div><p className="text-sm text-slate-600">Aucune carte bancaire n’est demandée. Ces boutons simulent le résultat du paiement.</p>{notice&&<Alert tone="warning">{notice}</Alert>}<div className="flex flex-col gap-3"><Button onClick={()=>pay('success')} loading={busy} disabled={data.status==='PROCESSING'}>Simuler un paiement réussi</Button><Button variant="secondary" onClick={()=>pay('failed')} disabled={busy||data.status==='PROCESSING'}>Simuler un échec</Button></div>{data.status==='PROCESSING'&&<p role="status" className="text-sm text-slate-600">Validation en cours. Actualisez la page dans un instant.</p>}</>}
  </section>;
}
