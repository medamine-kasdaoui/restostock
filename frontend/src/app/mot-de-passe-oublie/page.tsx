import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { AuthCard } from "@/components/shell/AuthCard";

export const metadata: Metadata = { title: "Mot de passe oublié", robots: { index: false, follow: false } };

export default function ForgotPasswordPage() {
  return <AuthCard title="Mot de passe oublié ?" subtitle="Recevez un lien personnel pour choisir un nouveau mot de passe."><ForgotPasswordForm /></AuthCard>;
}
