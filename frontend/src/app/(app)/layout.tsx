import { AppShell } from "@/components/shell/AppShell";
import { requireMe } from "@/lib/api-server";

/**
 * Layout de toutes les pages connectees (dossier "(app)" : les parentheses
 * creent un groupe de routes sans changer l'URL).
 * requireMe() redirige vers /connexion si la session est absente ou expiree.
 */
export default async function ConnectedLayout({ children }: LayoutProps<"/">) {
  const me = await requireMe();
  return <AppShell me={me}>{children}</AppShell>;
}
