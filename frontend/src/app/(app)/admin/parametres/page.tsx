import type { Metadata } from "next";
import { SettingsForm } from "@/components/forms/SettingsForm";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDateTime } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import type { RestaurantSettingsView } from "@/lib/types";

export const metadata: Metadata = { title: "Paramètres" };

export default async function SettingsPage() {
  const me = await requireMe();
  if (!can(me.user, Permission.SETTINGS_UPDATE)) return <Forbidden />;
  // Deux requetes independantes lancees en parallele.
  const [settings, options] = await Promise.all([
    apiGet<RestaurantSettingsView>("/settings"),
    apiGet<{ timezones: string[]; currencies: string[] }>("/settings/options"),
  ]);
  if (!settings || !options) return <Forbidden />;

  return (
    <>
      <PageHeader
        title="Paramètres du restaurant"
        description={`Dernière modification : ${formatDateTime(settings.settings.updatedAt, me.timezone)}`}
      />
      <SettingsForm initial={settings} timezones={options.timezones} currencies={options.currencies} />
    </>
  );
}
