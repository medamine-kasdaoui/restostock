import type { Metadata } from "next";
import Link from "next/link";
import { ChangePasswordForm } from "@/components/forms/ChangePasswordForm";
import { PushNotifications } from "@/components/pwa/PushNotifications";
import { WalletLoginCard } from "@/components/auth/WalletLoginCard";
import { LogoutButton } from "@/components/shell/LogoutButton";
import { buttonClass } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Mon compte" };

export default async function AccountPage() {
  const me = await requireMe();
  const u = me.user;
  return (
    <>
      <PageHeader title="Mon compte" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>Profil</CardTitle>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-slate-600">Nom</dt>
              <dd className="font-medium">{u.firstName} {u.lastName}</dd>
            </div>
            <div>
              <dt className="text-slate-600">E-mail</dt>
              <dd className="font-medium break-all">{u.email}</dd>
            </div>
            <div>
              <dt className="text-slate-600">Rôle actif</dt>
              <dd className="font-medium">{u.roleLabel}{u.organizationName ? ` · ${u.organizationName}` : ""}</dd>
            </div>
          </dl>
          <div className="mt-6 flex flex-wrap gap-2">
            {me.memberships.length > 1 && (
              <Link href="/choisir-organisation" className={buttonClass("secondary")}>
                Changer d&apos;organisation
              </Link>
            )}
            <Link href="/installation" className={buttonClass("secondary")}>
              Installer l&apos;application
            </Link>
            <LogoutButton variant="secondary" />
          </div>
        </Card>
        <Card>
          <CardTitle>Changer mon mot de passe</CardTitle>
          <p className="mb-4 text-sm text-slate-600">Vos autres sessions ouvertes seront fermées par sécurité.</p>
          <ChangePasswordForm />
        </Card>
        {/* Notifications de l'équipe (congés, rappels de pointage) : réglage propre à chaque appareil. */}
        {can(u, Permission.STAFF_SELF) && <PushNotifications />}
        <WalletLoginCard />
      </div>
      <p className="mt-5 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        Pour le mode hors ligne, les écrans et données consultés peuvent être conservés sur cet appareil pendant 12 heures maximum.
        Ils sont effacés à la déconnexion ou au changement d&apos;organisation. Les opérations en attente restent liées à votre compte jusqu&apos;à leur synchronisation ou suppression.
      </p>
    </>
  );
}
