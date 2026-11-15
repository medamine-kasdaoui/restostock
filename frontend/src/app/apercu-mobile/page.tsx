import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Aperçu mobile",
  description: "Apercu de RestoStock AI en dimensions de telephone (375 x 812 px).",
};

/**
 * Aide-visuel pour verifier le rendu mobile depuis un ordinateur :
 * affiche l'application dans un cadre telephone 375 x 812 px.
 * (Sur localhost:3000 normal, la mise en page s'adapte seule : barre laterale
 * au-dessus de 1024 px, barre de navigation en bas en dessous.)
 */
export default function ApercuMobilePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-slate-900 px-4 py-8">
      <p className="text-sm text-slate-300">
        Aperçu de RestoStock AI en dimensions téléphone — 375 × 812 px
      </p>

      {/* Cadre telephone : contenu exactement 375x812 (395x832 - 2x10 de bordure). */}
      <div className="h-[832px] w-[395px] overflow-hidden rounded-[44px] border-[10px] border-slate-700 bg-white shadow-[0_25px_60px_rgba(0,0,0,0.5)]">
        <iframe src="/" title="Aperçu mobile de RestoStock AI" className="h-full w-full border-0" />
      </div>

      <p className="max-w-md text-center text-xs leading-relaxed text-slate-400">
        Cette page est un aide-visuel. Sur <span className="text-slate-200">localhost:3000</span>, la mise en
        page s&apos;adapte automatiquement : barre latérale sur grand écran, barre du bas en dessous de
        1024 px (et sur téléphone).
      </p>
    </main>
  );
}
