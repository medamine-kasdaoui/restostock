'use client';
import { useState } from 'react';
import type { BalancePoint, Projection } from '@/lib/cash-forecast';

export function CashForecastChart({history,future,currency,decimals}:{history:BalancePoint[];future:Projection[];currency:string;decimals:number}) {
  const points = [...history,...future];
  const today = history.length-1;
  const [selected,setSelected] = useState(today);
  const index = Math.min(selected,points.length-1);
  const current = points[index];
  const scale = 10**decimals;
  const fmt = (v:number) => new Intl.NumberFormat('fr-FR',{maximumFractionDigits:decimals}).format(v/scale);
  const date = (v:string) => new Date(v+'T12:00:00Z').toLocaleDateString('fr-FR',{day:'2-digit',month:'short',timeZone:'UTC'});
  const vals = [...points.map(p=>p.balance),...future.flatMap(p=>[p.lower,p.upper])];
  const min = Math.min(...vals), max = Math.max(...vals), pad = Math.max((max-min)*0.12,scale);
  const low = min-pad, high = max+pad;
  const x = (i:number) => 100+i*650/Math.max(1,points.length-1);
  const y = (v:number) => 210-(v-low)/(high-low)*170;
  const coord = (v:number,i:number) => x(i)+','+y(v);
  const observed = history.map((p,i)=>coord(p.balance,i)).join(' ');
  const predicted = [history[today],...future].map((p,i)=>coord(p.balance,today+i)).join(' ');
  const band = [coord(history[today].balance,today),...future.map((p,i)=>coord(p.upper,today+i+1)),...future.map((p,i)=>coord(p.lower,today+i+1)).reverse()].join(' ');
  const labels = [...new Set([0,today,points.length-1])];
  return <section className="rounded-2xl border bg-white p-5">
    <h2 className="text-lg font-semibold">Évolution du solde en espèces</h2>
    <div className="my-3 flex flex-wrap gap-4 text-xs text-slate-700"><span className="flex items-center gap-2"><i className="w-6 border-t-2 border-teal-700"/>Observé</span><span className="flex items-center gap-2"><i className="w-6 border-t-2 border-dashed border-indigo-600"/>Estimé</span><span className="flex items-center gap-2"><i className="h-3 w-6 bg-indigo-100"/>Plage indicative</span></div>
    <div className="overflow-x-auto"><svg viewBox="0 0 800 250" className="w-full min-w-[540px]" role="img" aria-label={'Solde en '+currency+' par date. Les valeurs sont disponibles dans le tableau ci-dessous.'}>
      <text x="4" y="19" fill="#475569" fontSize="12">Solde ({currency})</text>
      {[0,1,2,3,4].map(i=>{const v=low+(high-low)*i/4;return <g key={i}><line x1="100" x2="750" y1={y(v)} y2={y(v)} stroke="#e2e8f0"/><text x="91" y={y(v)+4} textAnchor="end" fontSize="11" fill="#475569">{fmt(Math.round(v))}</text></g>})}
      {future.length>0 && <polygon points={band} fill="#e0e7ff"/>}
      <line x1={x(today)} x2={x(today)} y1="36" y2="213" stroke="#94a3b8" strokeDasharray="3 4"/>
      <text x={x(today)} y="23" textAnchor="middle" fontSize="12" fill="#475569">Aujourd’hui</text>
      <polyline points={observed} fill="none" stroke="#0f766e" strokeWidth="3"/>
      <polyline points={predicted} fill="none" stroke="#4f46e5" strokeWidth="3" strokeDasharray="6 5"/>
      {points.map((p,i)=><g key={p.date} onMouseEnter={()=>setSelected(i)} onClick={()=>setSelected(i)}><circle cx={x(i)} cy={y(p.balance)} r={i===index?5:3} fill={i<=today?'#0f766e':'#4f46e5'}/><circle cx={x(i)} cy={y(p.balance)} r="12" fill="transparent"><title>{`${date(p.date)} · ${fmt(p.balance)} ${currency}`}</title></circle></g>)}
      {labels.map(i=><text key={i} x={x(i)} y="235" textAnchor="middle" fontSize="12" fill="#475569">{date(points[i].date)}</text>)}
    </svg></div>
    <label className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-3 text-sm"><span>Explorer une date</span><select aria-label="Date du solde" value={index} onChange={e=>setSelected(Number(e.target.value))} className="rounded border bg-white p-1">{points.map((p,i)=><option key={p.date} value={i}>{date(p.date)}</option>)}</select><strong>{fmt(current.balance)} {currency}</strong><span>{index<=today?'observé':'estimé'}</span></label>
    <details className="mt-4 text-sm"><summary className="cursor-pointer">Afficher les valeurs par jour</summary><div className="overflow-x-auto"><table className="mt-3 w-full text-left"><thead><tr>{['Date','Type','Solde ('+currency+')','Plage indicative'].map(label=><th className="p-2" key={label}>{label}</th>)}</tr></thead><tbody>{points.map((p,i)=>{const f=future[i-today-1];return <tr className="border-t" key={p.date}><td className="p-2">{date(p.date)}</td><td>{f?'Estimé':'Observé'}</td><td>{fmt(p.balance)}</td><td>{f?fmt(f.lower)+' à '+fmt(f.upper):'—'}</td></tr>})}</tbody></table></div></details>
  </section>;
}
