import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/shell/AuthCard";
import { PaymentResult } from "@/components/client/PaymentResult";
import { getMe } from "@/lib/api-server";

export const metadata: Metadata = { title: "Paiement confirmé" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Retour apres paiement en ligne. L'etat affiche vient du SERVEUR (qui re-consulte
 * la passerelle si le webhook n'est pas encore arrive) : le navigateur ne decide
 * jamais de la reussite lui-meme.
 */
export default async function PaymentSuccessPage({ searchParams }: PageProps<"/payment/success">) {
  const { txn } = await searchParams;
  const transactionId = typeof txn === "string" && UUID_RE.test(txn) ? txn : null;

  const me = await getMe();
  if (!me) redirect(`/client/connexion?next=${encodeURIComponent(`/payment/success?txn=${txn ?? ""}`)}`);
  if (me.user.accountType !== "CLIENT") redirect("/accueil");

  return (
    <AuthCard title="Résultat du paiement" subtitle="Statut vérifié côté serveur auprès de la passerelle.">
      {transactionId ? (
        <PaymentResult transactionId={transactionId} mode="success" />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Aucune transaction à vérifier. Consultez l'historique de vos commandes.</p>
          <a
            href="/client/commandes"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"
          >
            Mes commandes
          </a>
        </div>
      )}
    </AuthCard>
  );
}
