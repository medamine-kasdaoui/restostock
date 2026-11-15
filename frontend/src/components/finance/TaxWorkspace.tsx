"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import type { HealthExplanation } from "@/lib/finance-health";
import { AiExplanation } from "./AiExplanation";

type TaxReport = {
  currency: string;
  period: { days: number; from: string; to: string };
  settings: { salesRate: number; purchaseRate: number; expenseRate: number; withholdingRate: number; taxId?: string; fiscalYearStartMonth: number };
  estimate: { salesGross: number; purchasesGross: number; expensesGross: number; pendingSalesGross: number; outputVat: number; inputVat: number; withholding: number; vatDue: number; credit: number };
  dataNote: string;
  disclaimer: string;
};

const money = (value: number, currency: string) =>
  new Intl.NumberFormat("fr-TN", { style: "currency", currency, minimumFractionDigits: 3 }).format(value / 1000);

export function TaxWorkspace({ canManage }: { canManage: boolean }) {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<TaxReport | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [analysis, setAnalysis] = useState<HealthExplanation | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const analysisVersion = useRef(0);

  // Analyse IA automatique a chaque nouveau rapport (periode ou taux modifies).
  async function analyse(period: number) {
    const version = ++analysisVersion.current;
    setAnalysing(true);
    try {
      const next = await api<HealthExplanation>("/finance/taxes/explain", { method: "POST", body: { days: period } });
      if (version === analysisVersion.current) setAnalysis(next);
    } catch {
      if (version === analysisVersion.current) setAnalysis(null);
    } finally {
      if (version === analysisVersion.current) setAnalysing(false);
    }
  }
  useEffect(() => {
    if (!report) return;
    const timer = setTimeout(() => void analyse(report.period.days), 0);
    return () => clearTimeout(timer);
  }, [report]);

  useEffect(() => {
    let active = true;
    api<TaxReport>(`/finance/taxes?days=${days}`)
      .then(next => { if (active) setReport(next); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger la fiscalité."); });
    return () => { active = false; };
  }, [days]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report) return;
    setBusy(true); setError(""); setSaved("");
    const form = new FormData(event.currentTarget);
    try {
      await api("/finance/taxes", { method: "PUT", body: {
        salesRate: Number(form.get("salesRate")), purchaseRate: Number(form.get("purchaseRate")),
        expenseRate: Number(form.get("expenseRate")), withholdingRate: Number(form.get("withholdingRate")),
        taxId: String(form.get("taxId") ?? ""), fiscalYearStartMonth: Number(form.get("fiscalYearStartMonth")),
      }});
      setSaved("Configuration fiscale enregistrée.");
      setReport(await api<TaxReport>(`/finance/taxes?days=${days}`));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible d’enregistrer la configuration."); }
    finally { setBusy(false); }
  }

  if (!report) return <p className="rounded-xl border bg-white p-6 text-slate-600">{error || "Chargement de la fiscalité…"}</p>;
  const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-sm text-slate-500">Estimation pour la période sélectionnée</p><h2 className="text-xl font-bold">TVA et obligations fiscales</h2></div>
      <select aria-label="Période fiscale" value={days} onChange={event => setDays(Number(event.target.value))} className="rounded-lg border p-2 text-sm">{[7, 30, 90].map(value => <option key={value} value={value}>{value} derniers jours</option>)}</select>
    </div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {saved && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{saved}</p>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className={card}><p className="text-xs font-semibold uppercase text-slate-500">TVA collectée</p><p className="mt-2 text-2xl font-bold">{money(report.estimate.outputVat, report.currency)}</p><p className="mt-1 text-xs text-slate-500">Sur les ventes TTC</p></div>
      <div className={card}><p className="text-xs font-semibold uppercase text-slate-500">TVA déductible</p><p className="mt-2 text-2xl font-bold">{money(report.estimate.inputVat, report.currency)}</p><p className="mt-1 text-xs text-slate-500">Achats et dépenses</p></div>
      <div className={`${card} border-brand-200 bg-brand-50`}><p className="text-xs font-semibold uppercase text-brand-800">TVA estimée à payer</p><p className="mt-2 text-2xl font-bold text-brand-950">{money(report.estimate.vatDue, report.currency)}</p><p className="mt-1 text-xs text-brand-800">Avant validation comptable</p></div>
      <div className={card}><p className="text-xs font-semibold uppercase text-slate-500">Crédit de TVA</p><p className="mt-2 text-2xl font-bold">{money(report.estimate.credit, report.currency)}</p><p className="mt-1 text-xs text-slate-500">Si la TVA déductible dépasse</p></div>
    </div>
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-slate-900 to-brand-900 p-5 text-white">
      <div><h3 className="font-semibold">Analyse fiscale par l’IA</h3><p className="mt-1 text-sm text-slate-300">Générée automatiquement à partir des montants ci-dessus : position de TVA et préparation de la déclaration.</p></div>
      <button onClick={() => void analyse(report.period.days)} disabled={analysing} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition hover:bg-brand-50 disabled:opacity-60"><span aria-hidden="true" className="text-brand-600">✦</span>{analysing ? "Analyse en cours…" : "Relancer l’analyse"}</button>
    </section>
    <AiExplanation loading={analysing} explanation={analysis} footer="L’IA commente une estimation calculée par le logiciel avec vos taux. Elle ne remplace pas votre comptable et ne déclare rien." />
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <section className={card}><h3 className="font-semibold">Base de calcul</h3><dl className="mt-4 divide-y divide-slate-100 text-sm"><div className="flex justify-between py-3"><dt>Ventes TTC clôturées</dt><dd className="font-semibold">{money(report.estimate.salesGross, report.currency)}</dd></div><div className="flex justify-between py-3"><dt>Commandes non clôturées</dt><dd className="font-semibold">{money(report.estimate.pendingSalesGross, report.currency)}</dd></div><div className="flex justify-between py-3"><dt>Achats TTC</dt><dd className="font-semibold">{money(report.estimate.purchasesGross, report.currency)}</dd></div><div className="flex justify-between py-3"><dt>Dépenses TTC</dt><dd className="font-semibold">{money(report.estimate.expensesGross, report.currency)}</dd></div><div className="flex justify-between py-3"><dt>Retenue estimée</dt><dd className="font-semibold">{money(report.estimate.withholding, report.currency)}</dd></div></dl><p className="mt-4 rounded-xl bg-sky-50 p-4 text-xs leading-5 text-sky-900">{report.dataNote}</p><p className="mt-3 rounded-xl bg-amber-50 p-4 text-xs leading-5 text-amber-900">{report.disclaimer}</p></section>
      {canManage && <form onSubmit={save} className={card}><h3 className="font-semibold">Configuration fiscale</h3><p className="mt-1 text-xs text-slate-500">À valider avec votre comptable.</p><div className="mt-4 space-y-3">{[["salesRate","TVA ventes (%)"],["purchaseRate","TVA achats (%)"],["expenseRate","TVA dépenses (%)"],["withholdingRate","Retenue (%)"]].map(([name,label]) => <label key={name} className="block text-sm">{label}<input name={name} type="number" min="0" max="100" step="0.01" defaultValue={report.settings[name as keyof TaxReport["settings"]] as number} className="mt-1 w-full rounded-lg border p-2" /></label>)}<label className="block text-sm">Identifiant fiscal<input name="taxId" defaultValue={report.settings.taxId ?? ""} className="mt-1 w-full rounded-lg border p-2" /></label><label className="block text-sm">Début de l’exercice<input name="fiscalYearStartMonth" type="number" min="1" max="12" defaultValue={report.settings.fiscalYearStartMonth} className="mt-1 w-full rounded-lg border p-2" /></label><button disabled={busy} className="w-full rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white">{busy ? "Enregistrement…" : "Enregistrer la configuration"}</button></div></form>}
    </div>
  </div>;
}
