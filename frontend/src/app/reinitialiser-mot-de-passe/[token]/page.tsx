import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { AuthCard } from "@/components/shell/AuthCard";

export const metadata: Metadata = { title: "Réinitialiser mon mot de passe", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ResetPasswordPage({ params }: PageProps<"/reinitialiser-mot-de-passe/[token]">) {
  const { token } = await params;
  return <AuthCard title="Choisir un nouveau mot de passe" subtitle="Protégez votre accès RestoStock avec un mot de passe que vous n’utilisez pas ailleurs."><ResetPasswordForm token={token} /></AuthCard>;
}
