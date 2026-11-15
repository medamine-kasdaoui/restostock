"use client";

import { createElement, useEffect, useState } from "react";

export function Dish3DViewer({ modelUrl, name, poster }: { modelUrl: string; name: string; poster?: string | null }) {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    import("@google/model-viewer").then(() => { if (active) setLoaded(true); }).catch(() => { if (active) setLoaded(false); });
    return () => { active = false; };
  }, []);

  if (!loaded) return <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-600">Chargement de la vue 3D…</div>;

  return <div className="overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white">
    {createElement("model-viewer", {
      src: modelUrl,
      alt: `Modèle 3D de ${name}`,
      poster: poster ?? undefined,
      "camera-controls": "",
      "auto-rotate": "",
      ar: "",
      "ar-modes": "webxr scene-viewer quick-look",
      "ar-scale": "auto",
      "shadow-intensity": "1",
      loading: "lazy",
      style: { display: "block", width: "100%", height: "320px", background: "transparent" },
    }, createElement("button", {
      slot: "ar-button",
      type: "button",
      className: "m-3 min-h-11 rounded-lg bg-brand-700 px-4 font-semibold text-white shadow hover:bg-brand-800",
    }, "Voir dans mon espace"))}
    <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Faites glisser pour tourner le plat. Sur un téléphone compatible, touchez « Voir dans mon espace » pour l’AR. Cette maquette générée peut différer du plat servi.</p>
  </div>;
}
