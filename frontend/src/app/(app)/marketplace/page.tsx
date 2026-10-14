import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/modules/ModulePlaceholder";

export const metadata: Metadata = { title: "Marketplace" };

/**
 * Module "Marketplace" — page provisoire.
 * Remplacez <ModulePlaceholder /> par votre interface. Gardez la verification
 * d'acces en tete de page (voir INTEGRATION.md, section 5).
 */
export default function Page() {
  return <ModulePlaceholder id="marketplace" />;
}
