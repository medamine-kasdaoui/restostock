"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";

type InstallPrompt = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [message, setMessage] = useState("Ouvrez le menu de votre navigateur pour installer l’application si cette option est proposée.");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const display = window.matchMedia("(display-mode: standalone)");
    const update = () => setInstalled(display.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    const available = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt); };
    const complete = () => { setInstalled(true); setPrompt(null); };
    const initial = window.setTimeout(update, 0);
    window.addEventListener("beforeinstallprompt", available);
    window.addEventListener("appinstalled", complete);
    display.addEventListener("change", update);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("beforeinstallprompt", available);
      window.removeEventListener("appinstalled", complete);
      display.removeEventListener("change", update);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    setBusy(true);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setMessage(choice.outcome === "accepted" ? "Installation acceptée. Retrouvez RestoStock parmi vos applications." : "Installation annulée. Vous pouvez continuer dans le navigateur.");
    } catch {
      setMessage("L’installation n’a pas pu être ouverte. Utilisez le menu de votre navigateur.");
    } finally { setPrompt(null); setBusy(false); }
  }

  return <div className="space-y-4">
    <p role="status" className="text-sm text-slate-700">{installed ? "RestoStock est installé sur cet appareil." : message}</p>
    {!installed && prompt && <Button onClick={install} loading={busy}>Installer RestoStock</Button>}
    {!installed && <div className="space-y-3 text-sm text-slate-600">
      <p>L’installation sur téléphone nécessite une adresse HTTPS ; une adresse IP locale en HTTP ne suffit pas.</p>
      <p><strong>iPhone ou iPad :</strong> ouvrez cette page dans Safari, touchez Partager, puis Sur l’écran d’accueil.</p>
      <p><strong>Android ou ordinateur :</strong> ouvrez le menu de Chrome ou Edge et choisissez Installer l’application, si l’option est disponible.</p>
    </div>}
  </div>;
}
