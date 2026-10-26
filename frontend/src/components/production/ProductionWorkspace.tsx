"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "@/lib/api-client";
import { Permission } from "@/lib/permissions";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Field, inputClass } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Alert, EmptyState } from "@/components/ui/States";
import { Dish3DViewer } from "@/components/orders/Dish3DViewer";

type Unit = "g" | "kg" | "ml" | "l" | "piece";
export type ProductionStock = { id: string; name: string; baseUnit: "g" | "ml" | "piece"; quantityOnHand: number; unitCostTnd: number | null; reorderLevel: number; active: boolean };
type Stock = ProductionStock;
type RecipeIngredient = { id?: string; stockItemId: string; name: string; quantity: number; unit: Unit; baseQuantity: number; availableQuantity: number; baseUnit: string; unitCostTnd?: number | null; lineCostTnd?: number | null; availablePortions: number };
export type ProductionRecipe = { id: string; name: string; category: string; description: string; instructions: string[]; allergens: string[]; yieldPortions: number; prepMinutes: number; sellingPriceTnd: number; approvalStatus: "PENDING_APPROVAL" | "APPROVED" | "REJECTED"; approvalNote: string | null; imageUrl: string | null; model3dStatus: "NOT_REQUESTED" | "GENERATING" | "READY" | "FAILED"; model3dProgress: number; model3dError: string | null; model3dUrl: string | null; model3dConfigured: boolean; model3dProvider: "V2Fun" | "Stability AI" | "Tripo" | null; otherCostPerPortionTnd: number | null; totalCostPerPortionTnd: number | null; ingredients: RecipeIngredient[]; materialCostTnd: number | null; costPerPortionTnd: number | null; marginPerPortionTnd: number | null; costComplete: boolean; menuEnabled: boolean; menuDescription: string; extras: { label: string; priceTnd: number }[]; removals: string[]; availablePortions: number; available: boolean; version: number };
type Recipe = ProductionRecipe;
export type ProductionMovement = { id: string; itemId: string; itemName: string; kind: string; quantityDelta: number; unit: string; note: string | null; createdAt: string };
type Movement = ProductionMovement;
type Suggestion = { id: string; isNewRecipe: true; name: string; category: string; description: string; prepMinutes: number; instructions: string[]; allergens: string[]; availablePortions: number; costPerPortionTnd: number | null; ingredients: { stockItemId: string; name: string; quantity: number; unit: Unit; availableQuantity: number; baseUnit: string }[]; reason: string };
export type ProductionInitialData = { stocks: ProductionStock[]; recipes: ProductionRecipe[]; movements: ProductionMovement[] };
type Props = { permissions: string[]; role: string | null; initial: ProductionInitialData };
type Draft = { name: string; category: string; description: string; menuDescription: string; imageUrl: string; yieldPortions: string; prepMinutes: string; sellingPriceTnd: string; otherCostPerPortionTnd: string; ingredients: { stockItemId: string; quantity: string; unit: Unit }[]; instructions: string; allergens: string; removals: string; extras: { label: string; priceTnd: string }[] };

const UNITS: { value: Unit; label: string }[] = [{ value: "g", label: "grammes (g)" }, { value: "kg", label: "kilogrammes (kg)" }, { value: "ml", label: "millilitres (ml)" }, { value: "l", label: "litres (l)" }, { value: "piece", label: "pièces" }];
const UNIT_BASE: Record<Unit, string> = { g: "g", kg: "g", ml: "ml", l: "ml", piece: "piece" };
const money = (value: number | null | undefined) => value === null || value === undefined ? "Non calculé" : `${value.toFixed(3)} DT`;
const quantity = (value: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 }).format(value);
const inventoryUnit = (base: Stock["baseUnit"]): Unit => base === "g" ? "kg" : base === "ml" ? "l" : "piece";
const inventoryFactor = (base: Stock["baseUnit"]) => base === "piece" ? 1 : 1000;
const freshDraft = (): Draft => ({ name: "", category: "Plats", description: "", menuDescription: "", imageUrl: "", yieldPortions: "1", prepMinutes: "20", sellingPriceTnd: "", otherCostPerPortionTnd: "", ingredients: [{ stockItemId: "", quantity: "", unit: "g" }], instructions: "", allergens: "", removals: "", extras: [] });
const errorText = (error: unknown) => error instanceof ApiError ? error.message : "Une erreur est survenue. Vérifiez votre connexion et réessayez.";

export function ProductionWorkspace({ permissions, role, initial }: Props) {
  const can = (permission: string) => permissions.includes(permission);
  const canCosts = can(Permission.COSTS_VIEW);
  const canManageRecipes = can(Permission.MENU_MANAGE);
  const canSuspendMenu = can(Permission.MENU_SUSPEND);
  const canStockManage = can(Permission.STOCK_MANAGE);
  const canStockAdjust = can(Permission.STOCK_ADJUST);
  const isPatron = role === "PATRON";
  const [tab, setTab] = useState<"recipes" | "approval" | "stock" | "menu" | "ideas">("recipes");
  const [stocks, setStocks] = useState<Stock[]>(initial.stocks);
  const [recipes, setRecipes] = useState<Recipe[]>(initial.recipes);
  const pendingRecipes = recipes.filter((recipe) => recipe.approvalStatus === "PENDING_APPROVAL");
  const [movements, setMovements] = useState<Movement[]>(initial.movements);
  const [selectedRecipeId, setSelectedRecipeId] = useState(initial.recipes[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Draft>(freshDraft());
  const recipeFormRef = useRef<HTMLDivElement>(null);
  const recipeDetailsRef = useRef<HTMLDivElement>(null);
  const scrollToRecipeDetails = useRef(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [recipeFormOpen, setRecipeFormOpen] = useState(false);
  const [stockFormOpen, setStockFormOpen] = useState(false);
  const [stockDraft, setStockDraft] = useState({ name: "", unit: "kg" as Unit, quantity: "", unitCostTnd: "", reorderLevel: "" });
  const [adjustingStockId, setAdjustingStockId] = useState<string | null>(null);
  const [adjustment, setAdjustment] = useState({ delta: "", note: "" });
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [suggestionMode, setSuggestionMode] = useState<"AI" | "RULES" | null>(null);
  const [suggestionMessage, setSuggestionMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [model3dRequestErrors, setModel3dRequestErrors] = useState<Record<string, string>>({});
  const [reviewPrices, setReviewPrices] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [recipeImageFile, setSelectedRecipeImageFile] = useState<File | null>(null);
  const [recipeImagePreview, setRecipeImagePreview] = useState<string | null>(null);

  function setRecipeImageFile(file: File | null) {
    setSelectedRecipeImageFile(file);
    setRecipeImagePreview(file ? URL.createObjectURL(file) : null);
  }

  useEffect(() => () => {
    if (recipeImagePreview) URL.revokeObjectURL(recipeImagePreview);
  }, [recipeImagePreview]);

  useEffect(() => {
    if (!recipeFormOpen || tab !== "recipes") return;
    const frame = window.requestAnimationFrame(() => {
      recipeFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById("recipe-name")?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [recipeFormOpen, tab]);

  useEffect(() => {
    if (!scrollToRecipeDetails.current || tab !== "recipes") return;
    scrollToRecipeDetails.current = false;
    const frame = window.requestAnimationFrame(() => recipeDetailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [selectedRecipeId, tab]);

  const loadData = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [stockResult, recipeResult] = await Promise.all([
        api<{ items: Stock[]; recentMovements: Movement[] }>("/production/stock"),
        api<{ items: Recipe[] }>("/production/recipes"),
      ]);
      setStocks(stockResult.items); setMovements(stockResult.recentMovements); setRecipes(recipeResult.items);
      setSelectedRecipeId((current) => current || recipeResult.items[0]?.id || "");
    } catch (err) { setError(errorText(err)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (!isPatron) return;
    const refreshPendingRecipes = async () => {
      try {
        const result = await api<{ items: Recipe[] }>("/production/recipes");
        setRecipes(result.items);
      } catch {
        // Keep the current view usable if a background refresh briefly fails.
      }
    };
    void refreshPendingRecipes();
    const timer = window.setInterval(() => { void refreshPendingRecipes(); }, 10000);
    return () => window.clearInterval(timer);
  }, [isPatron]);

  const generatingRecipeIds = recipes.filter((recipe) => recipe.model3dStatus === "GENERATING").map((recipe) => recipe.id).join(",");
  useEffect(() => {
    if (!isPatron || !generatingRecipeIds) return;
    let active = true;
    const poll = async () => {
      await Promise.all(generatingRecipeIds.split(",").map(async (recipeId) => {
        try {
          const result = await api<{ recipe: Recipe }>(`/production/recipes/${recipeId}/3d`);
          if (active) setRecipes((items) => items.map((item) => item.id === recipeId ? result.recipe : item));
        } catch {
          // Keep polling; short network or provider delays should not cancel a generation.
        }
      }));
    };
    const timer = window.setInterval(() => { void poll(); }, 5000);
    void poll();
    return () => { active = false; window.clearInterval(timer); };
  }, [generatingRecipeIds, isPatron]);

  const selectedRecipe = recipes.find((recipe) => recipe.id === selectedRecipeId) ?? null;
  const filteredRecipes = recipes.filter((recipe) => `${recipe.name} ${recipe.category}`.toLocaleLowerCase("fr").includes(search.toLocaleLowerCase("fr")));
  const draftIngredientCostPerPortion = useMemo(() => {
    const portions = Number(draft.yieldPortions);
    if (!Number.isFinite(portions) || portions < 1 || draft.ingredients.length === 0) return null;
    let total = 0;
    for (const line of draft.ingredients) {
      const item = stocks.find((stock) => stock.id === line.stockItemId && stock.active);
      const amount = Number(line.quantity);
      if (!item || item.unitCostTnd === null || !Number.isFinite(amount) || amount <= 0 || UNIT_BASE[line.unit] !== item.baseUnit) return null;
      const factor = line.unit === "kg" || line.unit === "l" ? 1000 : 1;
      total += amount * factor * item.unitCostTnd;
    }
    return Math.round((total / portions + Number.EPSILON) * 1000) / 1000;
  }, [draft.ingredients, draft.yieldPortions, stocks]);
  const lowStockCount = stocks.filter((stock) => stock.active && stock.quantityOnHand <= stock.reorderLevel).length;

  function startCreateRecipe() {
    setEditingId(null); setDraft(freshDraft()); setRecipeImageFile(null); setRecipeFormOpen(true); setNotice("");
  }
  function selectRecipe(recipeId: string) {
    if (recipeId === selectedRecipeId) {
      recipeDetailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    scrollToRecipeDetails.current = true;
    setSelectedRecipeId(recipeId);
  }
  function startEditRecipe(recipe: Recipe) {
    setEditingId(recipe.id);
    setRecipeImageFile(null);
    setDraft({ name: recipe.name, category: recipe.category, description: recipe.description, menuDescription: recipe.menuDescription, imageUrl: recipe.imageUrl ?? "", yieldPortions: String(recipe.yieldPortions), prepMinutes: String(recipe.prepMinutes), sellingPriceTnd: String(recipe.sellingPriceTnd), otherCostPerPortionTnd: recipe.otherCostPerPortionTnd === null ? "" : String(recipe.otherCostPerPortionTnd), ingredients: recipe.ingredients.map((line) => ({ stockItemId: line.stockItemId, quantity: String(line.quantity), unit: line.unit })), instructions: recipe.instructions.join("\n"), allergens: recipe.allergens.join(", "), removals: recipe.removals.join(", "), extras: recipe.extras.map((extra) => ({ label: extra.label, priceTnd: String(extra.priceTnd) })) });
    setRecipeFormOpen(true); setNotice(!isPatron && recipe.approvalStatus === "APPROVED" ? "Cette modification sera renvoyée au patron pour validation ; le plat sera retiré du menu pendant son examen." : "");
  }
  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) { setDraft((current) => ({ ...current, [key]: value })); }
  function updateDraftIngredient(index: number, patch: Partial<Draft["ingredients"][number]>) { setDraft((current) => ({ ...current, ingredients: current.ingredients.map((line, i) => i === index ? { ...line, ...patch } : line) })); }

  async function uploadRecipeImage(recipeId: string, file: File) {
    const form = new FormData();
    form.append("image", file);
    return api<{ recipe: Recipe }>(`/production/recipes/${recipeId}/image`, { method: "POST", body: form });
  }

  async function saveRecipe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setWorking(true); setError(""); setNotice("");
    try {
      const body = { ...draft, imageUrl: isPatron ? draft.imageUrl || null : undefined, yieldPortions: Number(draft.yieldPortions), prepMinutes: Number(draft.prepMinutes), sellingPriceTnd: isPatron ? Number(draft.sellingPriceTnd) : undefined, otherCostPerPortionTnd: draft.otherCostPerPortionTnd.trim() ? Number(draft.otherCostPerPortionTnd) : null, instructions: draft.instructions.split("\n").map((step) => step.trim()).filter(Boolean), allergens: draft.allergens.split(",").map((item) => item.trim()).filter(Boolean), removals: draft.removals.split(",").map((item) => item.trim()).filter(Boolean), ingredients: draft.ingredients.map((line) => ({ ...line, quantity: Number(line.quantity) })), extras: draft.extras.map((extra) => ({ ...extra, priceTnd: Number(extra.priceTnd) })) };
      const result = await api<{ recipe: Recipe }>(editingId ? `/production/recipes/${editingId}` : "/production/recipes", { method: editingId ? "PATCH" : "POST", body });
      let savedRecipe = result.recipe;
      setRecipes((items) => editingId ? items.map((item) => item.id === savedRecipe.id ? savedRecipe : item) : [...items, savedRecipe].sort((a, b) => a.name.localeCompare(b.name, "fr")));
      setSelectedRecipeId(savedRecipe.id);
      if (isPatron && recipeImageFile) {
        try {
          const uploaded = await uploadRecipeImage(savedRecipe.id, recipeImageFile);
          savedRecipe = uploaded.recipe;
          setRecipes((items) => items.map((item) => item.id === savedRecipe.id ? savedRecipe : item));
          setRecipeImageFile(null);
        } catch (uploadError) {
          setEditingId(savedRecipe.id);
          setNotice("La recette est enregistrée, mais la photo n’a pas été ajoutée. Vous pouvez réessayer.");
          setError(errorText(uploadError));
          return;
        }
      }
      setRecipeFormOpen(false); setNotice(editingId ? isPatron ? "La fiche recette a été mise à jour." : "La recette a été renvoyée au patron pour validation." : isPatron ? "La recette est enregistrée. Vous pouvez maintenant la proposer au menu." : "La demande a été envoyée au patron pour fixer le prix et l’examiner.");
    } catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }

  async function archiveRecipe(recipe: Recipe) {
    if (!window.confirm(`Archiver « ${recipe.name} » ? La recette sera retirée du menu et restera dans l’historique des productions.`)) return;
    setWorking(true); setError("");
    try { await api(`/production/recipes/${recipe.id}`, { method: "DELETE" }); setRecipes((items) => items.filter((item) => item.id !== recipe.id)); if (selectedRecipeId === recipe.id) setSelectedRecipeId(recipes.find((item) => item.id !== recipe.id)?.id ?? ""); setNotice("La recette a été archivée."); }
    catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }

  async function saveStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setWorking(true); setError("");
    try {
      const result = await api<{ item: Stock }>("/production/stock", { method: "POST", body: { ...stockDraft, quantity: Number(stockDraft.quantity || 0), unitCostTnd: Number(stockDraft.unitCostTnd || 0), reorderLevel: Number(stockDraft.reorderLevel || 0) } });
      setStocks((items) => [...items, result.item].sort((a, b) => a.name.localeCompare(b.name, "fr"))); setStockDraft({ name: "", unit: "kg", quantity: "", unitCostTnd: "", reorderLevel: "" }); setStockFormOpen(false); setNotice("L’ingrédient et son stock de départ ont été enregistrés."); await loadData();
    } catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }

  async function saveAdjustment(event: FormEvent<HTMLFormElement>, stock: Stock) {
    event.preventDefault(); setWorking(true); setError("");
    try {
      const displayUnit = inventoryUnit(stock.baseUnit);
      const result = await api<{ item: Stock }>(`/production/stock/${stock.id}/adjustments`, { method: "POST", body: { delta: Number(adjustment.delta), unit: displayUnit, note: adjustment.note } });
      setStocks((items) => items.map((item) => item.id === stock.id ? result.item : item)); setAdjustingStockId(null); setAdjustment({ delta: "", note: "" }); setNotice("La correction du stock a été enregistrée dans l’historique."); await loadData();
    } catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }

  async function setMenu(recipe: Recipe, menuEnabled: boolean) {
    setWorking(true); setError("");
    try { const result = await api<{ recipe: Recipe }>(`/production/recipes/${recipe.id}/menu`, { method: "PATCH", body: { menuEnabled } }); setRecipes((items) => items.map((item) => item.id === recipe.id ? result.recipe : item)); setNotice(menuEnabled ? `${recipe.name} est maintenant proposé au menu.` : `${recipe.name} a été retiré du menu.`); }
    catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }

  async function reviewRecipe(recipe: Recipe, action: "approve" | "reject") {
    setWorking(true); setError(""); setNotice("");
    try {
      const result = await api<{ recipe: Recipe }>(`/production/recipes/${recipe.id}/review`, { method: "POST", body: action === "approve" ? { action, sellingPriceTnd: Number(reviewPrices[recipe.id]) } : { action, note: reviewNotes[recipe.id] } });
      setRecipes((items) => items.map((item) => item.id === recipe.id ? result.recipe : item));
      setNotice(action === "approve" ? `« ${recipe.name} » est acceptée, son prix est fixé et le plat est publié au menu.` : `La demande pour « ${recipe.name} » a été refusée.`);
    } catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }

  async function uploadPhotoForRecipe(recipe: Recipe, file: File) {
    setWorking(true); setError(""); setNotice("");
    try {
      const result = await uploadRecipeImage(recipe.id, file);
      setRecipes((items) => items.map((item) => item.id === recipe.id ? result.recipe : item));
      setNotice(`La photo de « ${recipe.name} » a été ajoutée.`);
    } catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }

  async function generateRecipeModel(recipe: Recipe) {
    setWorking(true); setError(""); setNotice("");
    setModel3dRequestErrors((items) => ({ ...items, [recipe.id]: "" }));
    try {
      const result = await api<{ recipe: Recipe }>(`/production/recipes/${recipe.id}/3d`, { method: "POST" });
      setRecipes((items) => items.map((item) => item.id === recipe.id ? result.recipe : item));
      setNotice(result.recipe.model3dStatus === "READY" ? `Le modèle 3D de « ${recipe.name} » est prêt.` : result.recipe.model3dProvider === "V2Fun" ? `La création du modèle V2Fun Pro de « ${recipe.name} » est lancée. Coût estimé : 42 crédits.` : `La génération 3D de « ${recipe.name} » est lancée et peut consommer des crédits ${result.recipe.model3dProvider ?? "du fournisseur 3D"}.`);
    } catch (err) { const message = errorText(err); setError(message); setModel3dRequestErrors((items) => ({ ...items, [recipe.id]: message })); }
    finally { setWorking(false); }
  }

  async function getSuggestions() {
    setWorking(true); setError(""); setSuggestionMessage("");
    try { const result = await api<{ mode: "AI" | "RULES"; suggestions: Suggestion[]; message?: string }>("/production/suggestions"); setSuggestions(result.suggestions); setSuggestionMode(result.mode); setSuggestionMessage(result.message ?? ""); }
    catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }

  function startIdeaDraft(idea: Suggestion) {
    setEditingId(null);
    setDraft({ name: idea.name, category: idea.category, description: `Idée proposée par l’assistant : ${idea.description}`, menuDescription: idea.description, imageUrl: "", yieldPortions: "1", prepMinutes: String(idea.prepMinutes), sellingPriceTnd: "", otherCostPerPortionTnd: "", ingredients: idea.ingredients.map((line) => ({ stockItemId: line.stockItemId, quantity: String(line.quantity), unit: line.unit })), instructions: idea.instructions.join("\n"), allergens: idea.allergens.join(", "), removals: "", extras: [] });
    setRecipeFormOpen(true); setTab("recipes"); setError(""); setNotice(isPatron ? "Brouillon prérempli. Vérifiez la recette et fixez son prix avant de l’enregistrer." : "Brouillon prérempli. Vérifiez les ingrédients puis envoyez la recette au patron pour validation et fixation du prix.");
  }

  const tabs = [
    { id: "recipes" as const, label: "Recettes", visible: can(Permission.MENU_READ) },
    { id: "approval" as const, label: `Demandes à valider${pendingRecipes.length ? ` (${pendingRecipes.length})` : ""}`, visible: isPatron },
    { id: "stock" as const, label: "Ingrédients et stock", visible: can(Permission.STOCK_READ) },
    { id: "menu" as const, label: "Menu", visible: can(Permission.MENU_MANAGE) || canSuspendMenu },
    { id: "ideas" as const, label: "Suggestions", visible: can(Permission.MENU_READ) },
  ].filter((item) => item.visible);

  return <div className="space-y-6">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="text-sm font-semibold text-brand-700">MODULE 3 · MEMBRE 3</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Production et recettes</h1><p className="mt-2 max-w-2xl text-sm text-slate-600">Recettes, coûts, ingrédients et menu du restaurant au même endroit.</p><p className="mt-2 max-w-2xl text-sm text-slate-600">La préparation se lance depuis une commande acceptée et payée. Les ingrédients sont alors déduits automatiquement du stock.</p></div>
      {canManageRecipes && <Button onClick={startCreateRecipe}><Icon name="plus" className="h-4 w-4" /> Créer une recette</Button>}
    </header>

    {error && <Alert tone="error">{error}</Alert>}{notice && <Alert tone="success">{notice}</Alert>}
    <div className="grid gap-3 sm:grid-cols-3"><Metric label="Recettes" value={recipes.length} detail="Fiches techniques enregistrées" icon="chef" /><Metric label="Plats proposés" value={recipes.filter((recipe) => recipe.menuEnabled && recipe.available).length} detail="Disponibles selon le stock actuel" icon="menu" /><Metric label="Alertes de stock" value={lowStockCount} detail="Ingrédients au seuil ou en dessous" icon="alert" /></div>
    <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Sections production">{tabs.map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => { setTab(item.id); setError(""); setNotice(""); }} className={`min-h-11 shrink-0 rounded-lg px-4 text-sm font-semibold ${tab === item.id ? "bg-brand-700 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>{item.label}</button>)}</div>
    {loading ? <Card><p className="py-8 text-center text-sm text-slate-600">Chargement des recettes et du stock…</p></Card> : <>
      {tab === "approval" && <section className="space-y-4"><Card><CardTitle>Demandes de recettes</CardTitle><p className="-mt-2 text-sm text-slate-600">Vérifiez la fiche, fixez le prix de vente et acceptez pour publier le plat au menu. Une demande refusée reste dans l’historique des recettes.</p></Card>{pendingRecipes.length ? pendingRecipes.map((recipe) => <Card key={recipe.id}><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{recipe.name}</h2><p className="mt-1 text-sm text-slate-600">{recipe.category} · {recipe.prepMinutes} min · recette pour {recipe.yieldPortions} portion(s)</p><p className="mt-2 text-sm text-slate-700">{recipe.description || recipe.menuDescription || "Aucune description."}</p></div><Badge tone="warning">À examiner</Badge></div><div className="mt-4 grid gap-4 md:grid-cols-2"><div className="rounded-lg bg-slate-50 p-4"><p className="font-medium">Ingrédients</p><ul className="mt-2 space-y-1 text-sm text-slate-700">{recipe.ingredients.map((line) => <li key={line.id}>{line.name} · {quantity(line.quantity)} {line.unit}</li>)}</ul>{canCosts && <p className="mt-3 text-sm font-semibold">Coût matière estimé : {money(recipe.costPerPortionTnd)} / portion</p>}</div><div className="space-y-3"><Field id={`review-price-${recipe.id}`} label="Prix de vente choisi (DT / portion)" required><input id={`review-price-${recipe.id}`} className={inputClass} type="number" min="0.001" step="0.001" value={reviewPrices[recipe.id] ?? ""} onChange={(event) => setReviewPrices((items) => ({ ...items, [recipe.id]: event.target.value }))} required /></Field><Field id={`review-image-${recipe.id}`} label="Ajouter une photo du plat" hint="JPEG, PNG ou WebP · 4 Mo maximum"><input id={`review-image-${recipe.id}`} className={inputClass} type="file" accept="image/jpeg,image/png,image/webp" disabled={working} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void uploadPhotoForRecipe(recipe, file); event.currentTarget.value = ""; }} /></Field>{recipe.imageUrl && <img src={recipe.imageUrl} alt={`Aperçu de ${recipe.name}`} className="aspect-[4/3] max-h-48 rounded-lg object-cover" />}<Button loading={working} disabled={!reviewPrices[recipe.id] || Number(reviewPrices[recipe.id]) <= 0} onClick={() => void reviewRecipe(recipe, "approve")}>Accepter et publier au menu</Button><Field id={`review-note-${recipe.id}`} label="Motif du refus"><input id={`review-note-${recipe.id}`} className={inputClass} value={reviewNotes[recipe.id] ?? ""} onChange={(event) => setReviewNotes((items) => ({ ...items, [recipe.id]: event.target.value }))} maxLength={500} placeholder="Indiquez les modifications souhaitées" /></Field><Button variant="secondary" loading={working} disabled={(reviewNotes[recipe.id] ?? "").trim().length < 3} onClick={() => void reviewRecipe(recipe, "reject")}>Refuser la demande</Button></div></div></Card>) : <EmptyState title="Aucune demande à valider" description="Les nouvelles recettes envoyées par le chef apparaîtront ici." />}</section>}
      {tab === "recipes" && <section className="space-y-4">
        {recipeFormOpen && <div ref={recipeFormRef} tabIndex={-1} className="scroll-mt-24 outline-none"><Card><CardTitle>{editingId ? "Modifier la fiche recette" : "Nouvelle fiche recette"}</CardTitle><form onSubmit={saveRecipe} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2"><Field id="recipe-name" label="Nom du plat" required><input id="recipe-name" className={inputClass} value={draft.name} onChange={(e) => updateDraft("name", e.target.value)} maxLength={120} required /></Field><Field id="recipe-category" label="Catégorie" required><select id="recipe-category" className={inputClass} value={draft.category} onChange={(e) => updateDraft("category", e.target.value)}><option>Entrées</option><option>Plats</option><option>Desserts</option><option>Boissons</option><option>Autre</option></select></Field><Field id="recipe-description" label="Description client"><input id="recipe-description" className={inputClass} value={draft.menuDescription} onChange={(e) => updateDraft("menuDescription", e.target.value)} maxLength={300} placeholder="Ex. légumes de saison et sauce maison" /></Field>{isPatron && <Field id="recipe-image" label="Photo du plat" hint="JPEG, PNG ou WebP · 4 Mo maximum. Pour la génération 3D Stability AI, JPG, PNG et WebP sont acceptés."><div className="space-y-3"><input id="recipe-image" className={inputClass} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setRecipeImageFile(event.currentTarget.files?.[0] ?? null)} /><p className="text-xs text-slate-500">Une photo claire du plat dressé donnera le meilleur aperçu aux clients.</p>{(recipeImagePreview || draft.imageUrl) && <img src={recipeImagePreview || draft.imageUrl} alt={`Aperçu de ${draft.name || "votre plat"}`} className="aspect-[4/3] max-h-48 rounded-lg object-cover" />}</div></Field>}<Field id="recipe-notes" label="Notes pour l’équipe"><input id="recipe-notes" className={inputClass} value={draft.description} onChange={(e) => updateDraft("description", e.target.value)} maxLength={500} placeholder="Informations utiles sur le plat" /></Field><Field id="recipe-yield" label="Portions de référence" hint="Quantités d’ingrédients données pour ce nombre de portions." required><input id="recipe-yield" className={inputClass} type="number" min="1" max="1000" value={draft.yieldPortions} onChange={(e) => updateDraft("yieldPortions", e.target.value)} required /></Field><Field id="recipe-prep" label="Temps de préparation (min)" required><input id="recipe-prep" className={inputClass} type="number" min="1" max="1440" value={draft.prepMinutes} onChange={(e) => updateDraft("prepMinutes", e.target.value)} required /></Field>{isPatron ? <Field id="recipe-price" label="Prix de vente (DT)" required><input id="recipe-price" className={inputClass} type="number" step="0.001" min="0" value={draft.sellingPriceTnd} onChange={(e) => updateDraft("sellingPriceTnd", e.target.value)} required /></Field> : <p className="self-end rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Le patron fixera le prix après réception de la demande.</p>}<Field id="recipe-other-cost" label="Autres charges par portion (DT)" hint="Estimation facultative : énergie, emballage ou part de main-d’œuvre."><input id="recipe-other-cost" className={inputClass} type="number" step="0.001" min="0" value={draft.otherCostPerPortionTnd} onChange={(e) => updateDraft("otherCostPerPortionTnd", e.target.value)} /></Field><Field id="recipe-allergens" label="Allergènes (facultatif)" hint="Séparez les noms par des virgules."><input id="recipe-allergens" className={inputClass} value={draft.allergens} onChange={(e) => updateDraft("allergens", e.target.value)} maxLength={500} placeholder="gluten, lait, œufs" /></Field></div>
          <div><div className="mb-2 flex items-center justify-between gap-2"><h3 className="font-semibold">Ingrédients et quantités</h3><Button type="button" variant="secondary" onClick={() => updateDraft("ingredients", [...draft.ingredients, { stockItemId: "", quantity: "", unit: "g" }])}><Icon name="plus" className="h-4 w-4" /> Ajouter une ligne</Button></div>{stocks.filter((item) => item.active).length === 0 ? <Alert tone="warning">Ajoutez d’abord les ingrédients et leur stock dans l’onglet « Ingrédients et stock ».</Alert> : <div className="space-y-3">{draft.ingredients.map((line, index) => <div key={index} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(110px,0.7fr)_minmax(140px,1fr)_auto]"><Field id={`ingredient-${index}`} label="Ingrédient"><select id={`ingredient-${index}`} className={inputClass} value={line.stockItemId} onChange={(e) => { const item = stocks.find((stock) => stock.id === e.target.value); const unit = item ? inventoryUnit(item.baseUnit) : line.unit; updateDraftIngredient(index, { stockItemId: e.target.value, unit }); }} required><option value="">Choisir un ingrédient</option>{stocks.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><Field id={`ingredient-quantity-${index}`} label="Quantité"><input id={`ingredient-quantity-${index}`} className={inputClass} type="number" step="0.001" min="0.001" value={line.quantity} onChange={(e) => updateDraftIngredient(index, { quantity: e.target.value })} required /></Field><Field id={`ingredient-unit-${index}`} label="Unité"><select id={`ingredient-unit-${index}`} className={inputClass} value={line.unit} onChange={(e) => updateDraftIngredient(index, { unit: e.target.value as Unit })}>{UNITS.filter((unit) => { const item = stocks.find((stock) => stock.id === line.stockItemId); return !item || UNIT_BASE[unit.value] === item.baseUnit; }).map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}</select></Field><div className="flex items-end"><Button type="button" variant="ghost" className="text-red-700" aria-label="Supprimer cet ingrédient" disabled={draft.ingredients.length <= 1} onClick={() => updateDraft("ingredients", draft.ingredients.filter((_, i) => i !== index))}><Icon name="x" /></Button></div></div>)}</div>}<div className="mt-4 rounded-lg border border-brand-200 bg-brand-50 p-4"><p className="font-semibold text-slate-900">Coût des ingrédients estimé par portion</p>{!canCosts ? <p className="mt-1 text-sm text-slate-600">L’estimation est réservée aux personnes autorisées à consulter les coûts.</p> : draftIngredientCostPerPortion === null ? <p className="mt-1 text-sm text-slate-600">Choisissez les ingrédients et leurs quantités. Chaque ingrédient doit avoir un coût d’achat renseigné dans le stock.</p> : <p className="mt-1 text-xl font-bold text-brand-800">{money(draftIngredientCostPerPortion)} <span className="text-sm font-normal text-slate-600">pour 1 portion · estimation basée sur les coûts d’achat actuels</span></p>}<p className="mt-2 text-xs text-slate-600">Les autres charges éventuelles ne sont pas incluses dans cette estimation.</p></div></div>
          <div className="grid gap-4 md:grid-cols-2"><Field id="recipe-steps" label="Étapes de préparation" hint="Une étape par ligne."><textarea id="recipe-steps" className={`${inputClass} min-h-28 py-2`} value={draft.instructions} onChange={(e) => updateDraft("instructions", e.target.value)} maxLength={6000} placeholder="Préparer les ingrédients…&#10;Cuire…&#10;Dresser et servir…" /></Field><Field id="recipe-removals" label="Ingrédients que le client peut retirer" hint="Séparez par des virgules."><input id="recipe-removals" className={inputClass} value={draft.removals} onChange={(e) => updateDraft("removals", e.target.value)} placeholder="piment, coriandre" /></Field></div>
          <div className="flex flex-wrap gap-2"><Button type="submit" loading={working}>{isPatron ? "Enregistrer la recette" : "Envoyer au patron pour validation"}</Button><Button type="button" variant="secondary" onClick={() => setRecipeFormOpen(false)}>Annuler</Button></div>
        </form></Card></div>}
        <div className="grid gap-5 lg:grid-cols-[minmax(240px,0.75fr)_minmax(0,1.5fr)]"><Card className="!p-0"><div className="border-b border-slate-200 p-4"><label htmlFor="recipe-search" className="mb-2 block text-sm font-medium">Rechercher une recette</label><div className="relative"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input id="recipe-search" className={`${inputClass} pl-9`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom ou catégorie" /></div></div><div className="divide-y divide-slate-100">{filteredRecipes.map((recipe) => <button key={recipe.id} type="button" onClick={() => selectRecipe(recipe.id)} className={`w-full p-4 text-left hover:bg-slate-50 ${selectedRecipeId === recipe.id ? "bg-brand-50" : ""}`}><span className="flex items-center justify-between gap-2 font-semibold"><span>{recipe.name}</span><span className="text-xs font-normal text-slate-500">{canCosts ? money(recipe.totalCostPerPortionTnd) : ""}</span></span><span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500"><span>{recipe.category}</span><span>·</span><span>{recipe.prepMinutes} min</span>{recipe.approvalStatus === "PENDING_APPROVAL" ? <Badge tone="warning">À valider par le patron</Badge> : recipe.approvalStatus === "REJECTED" ? <Badge tone="danger">Demande refusée</Badge> : recipe.menuEnabled && <Badge tone={recipe.available ? "success" : "warning"}>{recipe.available ? "Au menu" : "Au menu · stock faible"}</Badge>}</span></button>)}{!filteredRecipes.length && <p className="p-5 text-sm text-slate-600">{recipes.length ? "Aucune recette ne correspond à la recherche." : "Aucune fiche recette pour l’instant. Créez une recette pour commencer."}</p>}</div></Card>
          <div ref={recipeDetailsRef} className="scroll-mt-24">{selectedRecipe ? <RecipeDetails recipe={selectedRecipe} canCosts={canCosts} canManage={canManageRecipes} isPatron={isPatron} working={working} onEdit={() => startEditRecipe(selectedRecipe)} onArchive={() => void archiveRecipe(selectedRecipe)} onGenerate3d={() => void generateRecipeModel(selectedRecipe)} onUploadPhoto={(file) => void uploadPhotoForRecipe(selectedRecipe, file)} model3dRequestError={model3dRequestErrors[selectedRecipe.id] ?? ""} /> : <Card><EmptyState title="Choisissez une recette" description="Les fiches techniques et leurs coûts apparaîtront ici." /></Card>}</div></div>
      </section>}

      {tab === "stock" && <section className="space-y-4">{stockFormOpen && <Card><CardTitle>Ajouter un ingrédient au stock</CardTitle><p className="-mt-2 mb-4 text-sm text-slate-600">Saisissez la quantité réellement disponible et son prix d’achat. Le prix sert au calcul du coût matière.</p><form onSubmit={saveStock} className="grid gap-4 md:grid-cols-2 xl:grid-cols-5"><Field id="stock-name" label="Nom de l’ingrédient" required><input id="stock-name" className={inputClass} value={stockDraft.name} onChange={(e) => setStockDraft({ ...stockDraft, name: e.target.value })} maxLength={120} required /></Field><Field id="stock-unit" label="Unité d’achat" required><select id="stock-unit" className={inputClass} value={stockDraft.unit} onChange={(e) => setStockDraft({ ...stockDraft, unit: e.target.value as Unit })}>{UNITS.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}</select></Field><Field id="stock-quantity" label="Quantité en stock" required><input id="stock-quantity" className={inputClass} type="number" step="0.001" min="0" value={stockDraft.quantity} onChange={(e) => setStockDraft({ ...stockDraft, quantity: e.target.value })} required /></Field><Field id="stock-cost" label={`Prix d’achat par ${stockDraft.unit}`} required><input id="stock-cost" className={inputClass} type="number" step="0.001" min="0.001" value={stockDraft.unitCostTnd} onChange={(e) => setStockDraft({ ...stockDraft, unitCostTnd: e.target.value })} required /></Field><Field id="stock-reorder" label="Alerte quand il reste moins de" hint={`En ${stockDraft.unit}`}><input id="stock-reorder" className={inputClass} type="number" step="0.001" min="0" value={stockDraft.reorderLevel} onChange={(e) => setStockDraft({ ...stockDraft, reorderLevel: e.target.value })} /></Field><div className="flex gap-2 md:col-span-2 xl:col-span-5"><Button type="submit" loading={working}>Enregistrer l’ingrédient</Button><Button type="button" variant="secondary" onClick={() => setStockFormOpen(false)}>Annuler</Button></div></form></Card>}
        <Card><CardTitle action={canStockManage ? <Button onClick={() => setStockFormOpen((value) => !value)}><Icon name="plus" className="h-4 w-4" /> Ajouter un ingrédient</Button> : undefined}>Stock des ingrédients</CardTitle><p className="-mt-2 mb-4 text-sm text-slate-600">Le stock est enregistré en g, ml ou pièce. Les quantités sont affichées en kg, litres ou pièces pour faciliter la lecture.</p><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="border-y border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-3 pr-3">Ingrédient</th><th className="py-3 pr-3">Disponible</th><th className="py-3 pr-3">Seuil d’alerte</th><th className="py-3 pr-3">Coût d’achat</th><th className="py-3 text-right">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{stocks.map((stock) => { const unit = inventoryUnit(stock.baseUnit); const factor = inventoryFactor(stock.baseUnit); const low = stock.quantityOnHand <= stock.reorderLevel; return <tr key={stock.id}><td className="py-3 pr-3 font-medium">{stock.name}</td><td className="py-3 pr-3"><span className={low ? "font-semibold text-amber-800" : "text-slate-800"}>{quantity(stock.quantityOnHand / factor)} {unit}{low ? " · Stock bas" : ""}</span></td><td className="py-3 pr-3">{quantity(stock.reorderLevel / factor)} {unit}</td><td className="py-3 pr-3">{stock.unitCostTnd === null ? "Réservé au responsable" : `${(stock.unitCostTnd * factor).toFixed(3)} DT / ${unit}`}</td><td className="py-3 text-right">{canStockAdjust && <Button type="button" variant="secondary" onClick={() => { setAdjustingStockId(stock.id); setAdjustment({ delta: "", note: "" }); }}>Corriger</Button>}</td></tr>; })}</tbody></table>{!stocks.length && <p className="py-8 text-center text-sm text-slate-600">Aucun ingrédient. Ajoutez vos stocks pour créer des recettes et calculer leur coût.</p>}</div>
          {adjustingStockId && (() => { const stock = stocks.find((item) => item.id === adjustingStockId); return stock ? <form className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4" onSubmit={(event) => void saveAdjustment(event, stock)}><h3 className="font-semibold">Corriger le stock : {stock.name}</h3><p className="mt-1 text-sm text-slate-600">Utilisez une quantité positive pour ajouter ou négative pour retirer. Un motif est conservé dans l’historique.</p><div className="mt-4 grid gap-4 md:grid-cols-2"><Field id="adjustment-delta" label={`Correction en ${inventoryUnit(stock.baseUnit)}`} hint="Ex. 2 pour ajouter ou −0,5 pour retirer." required><input id="adjustment-delta" className={inputClass} type="number" step="0.001" value={adjustment.delta} onChange={(e) => setAdjustment({ ...adjustment, delta: e.target.value })} required /></Field><Field id="adjustment-note" label="Motif de la correction" required><input id="adjustment-note" className={inputClass} value={adjustment.note} onChange={(e) => setAdjustment({ ...adjustment, note: e.target.value })} maxLength={500} required /></Field></div><div className="mt-4 flex gap-2"><Button type="submit" loading={working}>Enregistrer la correction</Button><Button type="button" variant="secondary" onClick={() => setAdjustingStockId(null)}>Annuler</Button></div></form> : null; })()}
          <MovementHistory movements={movements} /></Card></section>}


      {tab === "menu" && <Card><CardTitle>Menu du restaurant</CardTitle><p className="-mt-2 mb-4 text-sm text-slate-600">Les plats disponibles sont publiés sur le menu client. Si les ingrédients manquent, le plat reste visible comme indisponible.</p><div className="divide-y divide-slate-100">{recipes.map((recipe) => <div key={recipe.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{recipe.name}</p><Badge tone={recipe.available ? "success" : recipe.menuEnabled ? "warning" : "neutral"}>{recipe.available ? "Disponible" : recipe.menuEnabled ? "Au menu · rupture de stock" : "Retiré du menu"}</Badge></div><p className="mt-1 text-sm text-slate-600">{recipe.category} · {recipe.availablePortions} portion(s) réalisable(s){canCosts ? ` · coût de revient ${money(recipe.totalCostPerPortionTnd)} / portion` : ""}</p></div><div className="flex gap-2">{canManageRecipes && <Button variant={recipe.menuEnabled ? "secondary" : "primary"} disabled={!recipe.menuEnabled && recipe.availablePortions < 1} loading={working} onClick={() => void setMenu(recipe, !recipe.menuEnabled)}>{recipe.menuEnabled ? "Retirer du menu" : "Proposer au menu"}</Button>}{!canManageRecipes && canSuspendMenu && recipe.menuEnabled && <Button variant="secondary" loading={working} onClick={() => void setMenu(recipe, false)}>Suspendre</Button>}</div></div>)}</div>{!recipes.length && <EmptyState title="Votre menu est encore vide" description="Créez une recette, renseignez son prix et proposez-la au menu." />}</Card>}

      {tab === "ideas" && <section className="space-y-4"><Card><CardTitle action={<Button loading={working} onClick={() => void getSuggestions()}><Icon name="chef" className="h-4 w-4" /> Imaginer de nouveaux plats</Button>}>Assistant de recettes</CardTitle><p className="-mt-2 text-sm text-slate-600">Gemini propose des plats à partir des ingrédients disponibles. Sans clé Gemini valide, des pistes locales sont proposées. Rien n’est ajouté au menu automatiquement.</p>{suggestionMode && <div className="mt-4"><Badge tone={suggestionMode === "AI" ? "info" : "neutral"}>{suggestionMode === "AI" ? "Nouvelles idées par IA" : "Pistes locales selon le stock"}</Badge>{suggestionMessage && <p className="mt-3 text-sm text-slate-600">{suggestionMessage}</p>}</div>}{!suggestionMode && <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Lancez l’assistant pour imaginer des recettes inédites à partir de vos stocks.</p>}</Card>{suggestionMode && (suggestions.length ? <div className="grid gap-4 md:grid-cols-2">{suggestions.map((item) => <Card key={item.id}><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{item.name}</h3><p className="mt-1 text-sm text-slate-500">{item.category} · ingrédients suffisants pour {item.availablePortions} portion(s)</p></div><Badge tone="info">Nouvelle idée</Badge></div><p className="mt-3 text-sm text-slate-600">{item.description}</p><p className="mt-3 text-sm leading-6 text-slate-700">{item.reason}</p><div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">{canCosts && item.costPerPortionTnd !== null && <span>Coût matière estimé : {money(item.costPerPortionTnd)} / portion</span>}<span>Préparation : {item.prepMinutes} min</span></div><ul className="mt-3 list-inside list-disc text-sm text-slate-700">{item.ingredients.map((line) => <li key={`${item.id}-${line.stockItemId}`}>{line.name} : {quantity(line.quantity)} {line.unit} par portion <span className="text-xs text-slate-500">(stock : {quantity(line.availableQuantity)} {line.baseUnit})</span></li>)}</ul><p className="mt-3 text-xs text-slate-500">Allergènes possibles : {item.allergens.length ? item.allergens.join(", ") : "à vérifier selon vos produits"}</p>{item.instructions.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium text-slate-700">Voir les étapes de préparation</summary><ol className="mt-2 list-inside list-decimal space-y-1 text-slate-600">{item.instructions.map((step, index) => <li key={index}>{step}</li>)}</ol></details>}{canManageRecipes && <Button className="mt-4" variant="secondary" onClick={() => startIdeaDraft(item)}>Préparer la fiche recette</Button>}</Card>)}</div> : <EmptyState title="Aucune nouvelle idée pour le moment" description={suggestionMessage || "Relancez la recherche ou vérifiez que les ingrédients disponibles sont bien renseignés."} />)}</section>}
    </>}
  </div>;
}

function Metric({ label, value, detail, icon }: { label: string; value: number; detail: string; icon: "chef" | "menu" | "alert" }) {
  return <Card className="!p-4"><div className="flex items-start justify-between"><div><p className="text-sm text-slate-600">{label}</p><p className="mt-2 text-2xl font-bold">{value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></div><span className="rounded-lg bg-brand-50 p-2 text-brand-700"><Icon name={icon} className="h-5 w-5" /></span></div></Card>;
}

function RecipeDetails({ recipe, canCosts, canManage, isPatron, working, onEdit, onArchive, onGenerate3d, onUploadPhoto, model3dRequestError }: { recipe: Recipe; canCosts: boolean; canManage: boolean; isPatron: boolean; working: boolean; onEdit: () => void; onArchive: () => void; onGenerate3d: () => void; onUploadPhoto: (file: File) => void; model3dRequestError: string }) {
  const hasStoredPhoto = Boolean(recipe.imageUrl?.startsWith("/api/public/media/"));
  return <Card>
    <CardTitle action={<Badge tone={recipe.availablePortions > 0 ? "success" : "warning"}>{recipe.availablePortions > 0 ? `${recipe.availablePortions} portions possibles` : "Stock insuffisant"}</Badge>}>{recipe.name}</CardTitle>
    <p className="-mt-2 mb-5 text-sm text-slate-500">{recipe.category} · {recipe.prepMinutes} min · recette pour {recipe.yieldPortions} portion(s)</p>
    {recipe.imageUrl && <img src={recipe.imageUrl} alt={`Photo de ${recipe.name}`} className="mb-4 max-h-72 w-full rounded-xl object-cover" />}
    {isPatron && <section className="mb-5 rounded-xl border border-brand-100 bg-brand-50 p-4" aria-label="Modèle 3D du plat">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-slate-900">Aperçu 3D et réalité augmentée</h3><p className="mt-1 text-sm text-slate-600">V2Fun crée un modèle Pro texturé depuis la photo. Une seule vue reste une reconstruction estimée : une photo nette, de face et avec un fond simple aide à obtenir un meilleur résultat.</p></div>{recipe.model3dStatus === "GENERATING" ? <Badge tone="info">{recipe.model3dProvider === "V2Fun" ? "Traitement V2Fun" : `Génération · ${recipe.model3dProgress}%`}</Badge> : recipe.model3dStatus === "READY" ? <Badge tone="success">Modèle 3D prêt</Badge> : recipe.model3dStatus === "FAILED" ? <Badge tone="warning">À relancer</Badge> : <Badge tone="neutral">Facultatif</Badge>}</div>
      {recipe.model3dStatus === "GENERATING" && <div className="mt-3 h-2 overflow-hidden rounded-full bg-white"><div className={`h-full rounded-full bg-brand-600 ${recipe.model3dProvider === "V2Fun" ? "w-1/3 animate-pulse" : "transition-all"}`} style={recipe.model3dProvider === "V2Fun" ? undefined : { width: `${recipe.model3dProgress}%` }} /></div>}
      {(model3dRequestError || recipe.model3dError) && <p role="alert" className="mt-3 text-sm text-amber-900">{model3dRequestError || recipe.model3dError}</p>}
      {!recipe.model3dConfigured && <p className="mt-3 text-sm text-slate-700">Pour activer cette option, ajoutez <code className="rounded bg-white px-1">V2FUN_API_KEY</code> dans le fichier <code className="rounded bg-white px-1">.env</code> du backend, puis redémarrez le serveur.</p>}
      {isPatron && <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3"><label htmlFor={`recipe-details-image-${recipe.id}`} className="block text-sm font-medium text-slate-800">{hasStoredPhoto ? "Remplacer la photo du plat" : "Ajouter la photo du plat"}</label><input id={`recipe-details-image-${recipe.id}`} className={`${inputClass} mt-2`} type="file" accept="image/jpeg,image/png,image/webp" disabled={working} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) onUploadPhoto(file); event.currentTarget.value = ""; }} /><p className="mt-2 text-xs text-slate-500">La photo sera ajoutée immédiatement. {recipe.model3dProvider === "V2Fun" ? "Modèle Pro texturé avec PBR : 42 crédits V2Fun par génération." : recipe.model3dProvider === "Stability AI" ? "Chaque génération réussie coûte 10 crédits Stability AI." : "Utilisez une photo JPG ou PNG pour Tripo."}</p></div>}
      {recipe.model3dConfigured && recipe.model3dStatus !== "GENERATING" && <Button className="mt-3" variant="secondary" disabled={working || !hasStoredPhoto} loading={working} onClick={onGenerate3d}>{recipe.model3dUrl ? "Regénérer le modèle 3D" : "Générer le modèle 3D"}</Button>}
      {recipe.model3dConfigured && recipe.model3dStatus === "GENERATING" && <p className="mt-3 text-sm text-slate-600">{recipe.model3dProvider === "V2Fun" ? "V2Fun prépare le modèle Pro et ses textures. Le suivi se met à jour automatiquement ; coût estimé : 42 crédits." : `La génération se poursuit automatiquement avec ${recipe.model3dProvider ?? "le fournisseur 3D"}.`}</p>}
      {recipe.model3dUrl && <div className="mt-4"><Dish3DViewer modelUrl={recipe.model3dUrl} name={recipe.name} poster={recipe.imageUrl} /></div>}
    </section>}{!isPatron && !hasStoredPhoto && <p className="mt-3 text-sm text-slate-700">La photo et la génération 3D sont ajoutées par le patron depuis son compte.</p>}
    <p className="mb-4 text-sm text-slate-700">{recipe.description || "Aucune note interne."}</p>
    <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left text-sm"><thead className="border-y border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-3 pr-3">Ingrédient</th><th className="py-3 pr-3">Quantité pour la recette</th><th className="py-3 pr-3">Disponible</th>{canCosts && <th className="py-3 text-right">Coût matière</th>}</tr></thead><tbody className="divide-y divide-slate-100">{recipe.ingredients.map((line) => <tr key={line.id}><td className="py-3 pr-3 font-medium">{line.name}</td><td className="py-3 pr-3">{quantity(line.quantity)} {line.unit}</td><td className="py-3 pr-3">{quantity(line.availableQuantity)} {line.baseUnit}</td>{canCosts && <td className="py-3 text-right">{money(line.lineCostTnd)}</td>}</tr>)}</tbody></table></div>
    {canCosts && <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><CostTile label="Coût des ingrédients / portion" value={money(recipe.costPerPortionTnd)} /><CostTile label="Autres charges estimées / portion" value={money(recipe.otherCostPerPortionTnd)} /><CostTile label="Coût de revient estimé / portion" value={money(recipe.totalCostPerPortionTnd)} /><CostTile label="Prix de vente" value={money(recipe.sellingPriceTnd)} /><CostTile label="Marge estimée / portion" value={money(recipe.marginPerPortionTnd)} /></div>}
    {canCosts && <p className="mt-4 text-xs leading-5 text-slate-500">Le coût de revient estimé additionne les ingrédients et les autres charges par portion que vous avez saisies (énergie, emballage ou part de main-d’œuvre). Ajustez cette estimation à vos coûts réels.</p>}
    {recipe.instructions.length > 0 && <div className="mt-5"><h3 className="font-semibold">Préparation</h3><ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate-700">{recipe.instructions.map((step, index) => <li key={index}>{step}</li>)}</ol></div>}
    {recipe.allergens.length > 0 && <p className="mt-4 text-sm"><strong>Allergènes :</strong> {recipe.allergens.join(", ")}</p>}
    {canManage && <div className="mt-5 flex flex-wrap gap-2"><Button variant="secondary" disabled={working} onClick={onEdit}>Modifier la fiche</Button><Button variant="danger" disabled={working} onClick={onArchive}>Archiver</Button></div>}
  </Card>;
}

function CostTile({ label, value }: { label: string; value: string }) { return <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 font-semibold">{value}</p></div>; }

function MovementHistory({ movements }: { movements: Movement[] }) {
  if (!movements.length) return null;
  const label: Record<string, string> = { OPENING: "Stock de départ", ADJUSTMENT: "Correction", PRODUCTION: "Consommation en production", PURCHASE_RECEIPT: "Réception achat" };
  return <div className="mt-6 border-t border-slate-200 pt-5"><h3 className="mb-3 font-semibold">Derniers mouvements</h3><div className="divide-y divide-slate-100">{movements.map((item) => <p key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span><strong>{item.itemName}</strong> · {label[item.kind] ?? item.kind}{item.note ? ` · ${item.note}` : ""}</span><span className={item.quantityDelta < 0 ? "text-red-700" : "text-emerald-700"}>{item.quantityDelta > 0 ? "+" : ""}{quantity(item.quantityDelta)} {item.unit}</span></p>)}</div></div>;
}
