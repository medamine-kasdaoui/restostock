import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/shell/AuthCard";
import { PaymentResult } from "@/components/client/PaymentResult";
import { getMe } from "@/lib/api-server";

export const metadata: Metadata = { title: "Paiement interrompu" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Retour sans paiement (annulation ou echec de la passerelle). On relit quand
 * meme l'etat cote serveur : parfois le paiement a ete confirme malgre le
 * retour interrompu (le webhook a gagne).
 */
export default async function PaymentCancelPage({ searchParams }: PageProps<"/payment/cancel">) {
  const { txn } = await searchParams;
  const transactionId = typeof txn === "string" && UUID_RE.test(txn) ? txn : null;

  const me = await getMe();
  if (!me) redirect(`/client/connexion?next=${encodeURIComponent(`/payment/cancel?txn=${txn ?? ""}`)}`);
  if (me.user.accountType !== "CLIENT") redirect("/accueil");

  return (
    <AuthCard title="Paiement non abouti" subtitle="Vérifiez le statut réel du paiement avant de réessayer.">
      {transactionId ? (
        <PaymentResult transactionId={transactionId} mode="cancel" />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Aucune transaction à vérifier. Vous pouvez relancer votre commande.</p>
          <a
            href="/m/lejasmin"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"
          >
            Retour au menu
          </a>
        </div>
      )}
    </AuthCard>
  );
}
