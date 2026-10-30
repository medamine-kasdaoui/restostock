"use client";
import Link from "next/link";
import { useEffect,useState } from "react";
import { api } from "@/lib/api-client";
import { Icon } from "@/components/ui/Icon";
export function RegistrationNotification(){const [count,setCount]=useState(0);useEffect(()=>{let active=true;const update=()=>api<{pendingCount:number}>('/registrations').then(d=>{if(active)setCount(d.pendingCount)}).catch(()=>{});const initial=setTimeout(()=>void update(),0),timer=setInterval(()=>void update(),20000);return()=>{active=false;clearTimeout(initial);clearInterval(timer)}},[]);return <Link href="/admin/inscriptions" aria-label={`Inscriptions : ${count} demande${count>1?'s':''} en attente`} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-brand-50"><Icon name="users" className="h-4 w-4"/><span>Inscriptions</span>{count>0&&<span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-700 px-1 text-white">{count}</span>}</Link>}
