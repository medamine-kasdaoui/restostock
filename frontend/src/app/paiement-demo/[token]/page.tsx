import type { Metadata } from "next";
import { Logo } from "@/components/shell/Logo";
import { DemoPayment } from "@/components/onboarding/DemoPayment";
export const metadata:Metadata={title:"Activation de votre espace",robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function Page({params}:PageProps<'/paiement-demo/[token]'>){const{token}=await params;return <main className="mx-auto max-w-lg space-y-6 px-4 py-8"><Logo/><div><h1 className="text-2xl font-bold">Une dernière étape</h1><p className="mt-2 text-sm text-slate-600">Activez votre espace professionnel RestoStock.</p></div><DemoPayment token={token}/></main>}
