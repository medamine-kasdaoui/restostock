import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ClientRegisterForm } from "@/components/client/ClientRegisterForm";
import { AuthCard } from "@/components/shell/AuthCard";
import { getMe } from "@/lib/api-server";
import { safeNextPath } from "@/lib/safe-next-path";

export const metadata: Metadata = { title: "Créer un compte" };

/** Inscription d'un client (table users existante). Accessible sans session. */
export default async function ClientRegisterPage({ searchParams }: PageProps<"/client/inscription">) {
  const params = await searchParams;
  const me = await getMe();
  if (me?.user.accountType === "CLIENT") redirect(safeNextPath(params.next, "/client"));
  if (me) redirect(me.needsOrganizationChoice ? "/choisir-organisation" : "/accueil");

  const next = safeNextPath(params.next, "/client");

  return (
    <AuthCard title="Créer un compte" subtitle="Commandez, payez en ligne et réservez votre table en quelques secondes." wide>
      <ClientRegisterForm next={next} />
      <p className="mt-4 text-center text-xs text-slate-500">
        <Link href="/" className="hover:text-slate-700 hover:underline">
          Retour au site
        </Link>
      </p>
    </AuthCard>
  );
}
