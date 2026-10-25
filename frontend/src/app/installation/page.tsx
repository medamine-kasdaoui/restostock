import type { Metadata } from "next";
import { InstallApp } from "@/components/pwa/InstallApp";
import { Logo } from "@/components/shell/Logo";
import { Card, CardTitle } from "@/components/ui/Card";
import { LinkButton } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Installer RestoStock" };

export default function InstallationPage() {
  return <main className="mx-auto min-h-screen max-w-2xl space-y-6 px-4 py-8">
    <Logo />
    <div className="space-y-2">
      <h1 className="text-2xl font-bold">RestoStock sur votre appareil</h1>
      <p className="text-slate-600">Accédez à votre espace depuis une icône, dans une fenêtre dédiée.</p>
    </div>
    <Card><CardTitle>Installer l’application</CardTitle><InstallApp /></Card>
    <Card><CardTitle>En cas de coupure réseau</CardTitle>
      <p className="text-sm text-slate-600">Après une première visite en ligne, une page d’aide reste accessible sans connexion. Les comptes, les mots de passe et l’historique ne sont pas enregistrés dans le cache hors ligne. Les modifications nécessitent une connexion au serveur.</p>
    </Card>
    <LinkButton href="/">Retour à RestoStock</LinkButton>
  </main>;
}
