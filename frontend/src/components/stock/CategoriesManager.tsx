"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert, EmptyState } from "../ui/States";
import type { CategoryView } from "@/lib/stock";

interface Props {
  categories: CategoryView[];
  canManage: boolean;
}

/**
 * Creation / renommage / archivage des categories. L'archivage est LOGIQUE :
 * les ingredients rattaches restent visibles et l'historique est conserve.
 */
export function CategoriesManager({ categories, canManage }: Props) {
  const router = useRouter();
  const online = useOnlineStatus();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Edition en cours : id de la categorie, sinon null.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [confirmArchive, setConfirmArchive] = useState<CategoryView | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function reset() {
    setName("");
    setDescription("");
    setEditingId(null);
    setEditName("");
    setEditDescription("");
    setErrors({});
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const local: Record<string, string> = {};
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) local.name = "Le nom doit contenir entre 2 et 80 caractères.";
    if (description.length > 255) local.description = "255 caractères maximum.";
    setErrors(local);
    if (Object.keys(local).length) return;

    setLoading(true);
    try {
      await api("/stock/categories", { method: "POST", body: { name: trimmed, description: description.trim() || undefined } });
      setMessage({ tone: "success", text: `Catégorie « ${trimmed} » créée.` });
      reset();
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ tone: "error", text: err.message });
      }
    }
    setLoading(false);
  }

  async function onSaveEdit(id: string) {
    setMessage(null);
    const trimmed = editName.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setErrors({ editName: "Le nom doit contenir entre 2 et 80 caractères." });
      return;
    }
    setBusyId(id);
    try {
      await api(`/stock/categories/${id}`, { method: "PATCH", body: { name: trimmed, description: editDescription.trim() || undefined } });
      setMessage({ tone: "success", text: "Catégorie enregistrée." });
      reset();
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors({ editName: err.fields.name ?? err.message });
        setMessage({ tone: "error", text: err.message });
      }
    }
    setBusyId(null);
  }

  async function onToggleActive(category: CategoryView) {
    setBusyId(category.id);
    setMessage(null);
    try {
      await api(`/stock/categories/${category.id}`, { method: "PATCH", body: { active: !category.active } });
      setMessage({
        tone: "success",
        text: category.active ? `« ${category.name} » archivée.` : `« ${category.name} » réactivée.`,
      });
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setMessage({ tone: "error", text: err.message });
    }
    setBusyId(null);
    setConfirmArchive(null);
  }

  return (
    <div className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      {canManage && (
        <Card>
          <CardTitle>{editingId ? "Modifier une catégorie" : "Nouvelle catégorie"}</CardTitle>
          <form onSubmit={editingId ? (e) => { e.preventDefault(); void onSaveEdit(editingId); } : onCreate} noValidate className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="name" label="Nom" error={errors.name} required>
                <input
                  {...fieldA11y("name", errors.name)}
                  className={inputClass}
                  value={editingId ? editName : name}
                  onChange={(e) => (editingId ? setEditName(e.target.value) : setName(e.target.value))}
                  maxLength={80}
                  autoComplete="off"
                />
              </Field>
              <Field id="description" label="Description" error={errors.description}>
                <input
                  {...fieldA11y("description", errors.description)}
                  className={inputClass}
                  value={editingId ? editDescription : description}
                  onChange={(e) => (editingId ? setEditDescription(e.target.value) : setDescription(e.target.value))}
                  maxLength={255}
                />
              </Field>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {editingId && (
                <Button type="button" variant="secondary" onClick={reset}>
                  Annuler
                </Button>
              )}
              <Button type="submit" loading={loading} disabled={!online}>
                {editingId ? "Enregistrer" : "Créer la catégorie"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <CardTitle>Catégories ({categories.length})</CardTitle>
        {categories.length === 0 ? (
          <EmptyState title="Aucune catégorie" description="Créez des classes pour organiser vos ingrédients." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {categories.map((c) => (
              <li key={c.id} className="py-3">
                {editingId === c.id ? (
                  <p className="text-sm text-slate-600">Utilisez le formulaire ci-dessus pour terminer la modification.</p>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{c.name}</span>
                        {!c.active && <Badge tone="neutral">Archivée</Badge>}
                        <span className="text-xs text-slate-500">{c.ingredientsCount} ingrédient(s)</span>
                      </p>
                      {c.description && <p className="mt-0.5 text-sm text-slate-600">{c.description}</p>}
                    </div>
                    {canManage && (
                      <div className="flex shrink-0 gap-2">
                        <Button
                          variant="secondary"
                          className="!min-h-9 !px-3 !text-xs"
                          onClick={() => {
                            setEditingId(c.id);
                            setEditName(c.name);
                            setEditDescription(c.description ?? "");
                            setErrors({});
                          }}
                          disabled={busyId === c.id}
                        >
                          Modifier
                        </Button>
                        <Button
                          variant={c.active ? "ghost" : "secondary"}
                          className="!min-h-9 !px-3 !text-xs"
                          onClick={() => (c.active ? setConfirmArchive(c) : void onToggleActive(c))}
                          loading={busyId === c.id}
                        >
                          {c.active ? "Archiver" : "Réactiver"}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={confirmArchive !== null}
        title={`Archiver « ${confirmArchive?.name ?? ""} » ?`}
        confirmLabel="Archiver"
        danger
        loading={busyId !== null}
        onConfirm={() => confirmArchive && void onToggleActive(confirmArchive)}
        onCancel={() => setConfirmArchive(null)}
      >
        La catégorie ne sera plus proposée aux nouveaux ingrédients. Les {confirmArchive?.ingredientsCount ?? 0} ingrédient(s) déjà rattachés restent visibles, avec leur historique.
      </ConfirmDialog>
    </div>
  );
}
