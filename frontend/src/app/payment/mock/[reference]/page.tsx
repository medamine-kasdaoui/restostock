import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/shell/AuthCard";
import { Alert } from "@/components/ui/States";
import { MockCheckout } from "@/components/client/MockCheckout";
import { apiGetClient, getMe } from "@/lib/api-server";
import type { ClientPaymentView } from "@/lib/types";

export const metadata: Metadata = { title: "Paiement" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Guichet de paiement de TEST (provider mock). Sans session client on revient
 * ici apres connexion : le paiement en ligne exige un compte (le backend
 * repond 401 CLIENT_REQUIRED sinon).
 */
export default async function MockPaymentPage({ params, searchParams }: PageProps<"/payment/mock/[reference]">) {
  const { reference } = await params;
  const { txn } = await searchParams;

  const me = await getMe();
  if (!me) redirect(`/client/connexion?next=${encodeURIComponent(`/payment/mock/${reference}?txn=${txn ?? ""}`)}`);
  if (me.user.accountType !== "CLIENT") redirect("/accueil");

  const transactionId = typeof txn === "string" && UUID_RE.test(txn) ? txn : null;
  const view = transactionId ? await apiGetClient<ClientPaymentView | null>(`/client/payments/${transactionId}`) : null;

  // Deja regle ou expire : plus rien a tenter. Un ECHEC laisse retenter.
  const settled = view ? view.payment.status === "SUCCEEDED" || view.payment.status === "EXPIRED" : false;

  return (
    <AuthCard title="Paiement sécurisé" subtitle="Environnement de démonstration — aucune carte réelle.">
      <div className="space-y-4">
        {!transactionId && (
          <Alert tone="warning">Référence de transaction absente ou invalide. Reprenez votre commande depuis « Mes commandes ».</Alert>
        )}
        {view && view.payment.status === "FAILED" && (
          <Alert tone="error">{view.payment.failureReason ?? "Le paiement a échoué. Vous pouvez réessayer."}</Alert>
        )}
        <MockCheckout
          reference={reference}
          transactionId={transactionId}
          amount={view?.payment.amount ?? null}
          currency={view?.payment.currency ?? "TND"}
          dailyNumber={view?.order?.dailyNumber ?? null}
          alreadySettled={settled}
        />
        <p className="text-center text-xs text-slate-500">
          <a href="/client/commandes" className="hover:text-slate-700 hover:underline">Retour à mes commandes</a>
        </p>
      </div>
    </AuthCard>
  );
}
