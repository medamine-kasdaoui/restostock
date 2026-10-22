"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, apiUpload, ApiError } from "@/lib/api-client";
import { Button } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { Field, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";
import { SCAN_DOCUMENT_TYPE_LABELS, type ScanDocumentType, type ScanView } from "@/lib/stock";

const MAX_BYTES = 8 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

interface UploadResponse {
  documentUrl: string;
  contentType: string;
  size: number;
}

/**
 * Depose d'une facture ou d'un bon de livraison (Etape 6) :
 *  - "Photographier" ouvre l'appareil photo arriere du telephone (attribut capture),
 *    "Parcourir" permet de choisir une image deja enregistree ;
 *  - le fichier part par le relai Next.js (/api/scans/upload) qui verifie la
 *    session et le contenu, puis le backend cree le scan (statut "a confirmer") ;
 *  - aucun mouvement de stock n'est cree ici : c'est la confirmation humaine
 *    (Etape 7) qui entrera les lignes.
 */
export function ScanUploadForm() {
  const router = useRouter();
  const online = useOnlineStatus();
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  const [documentType, setDocumentType] = useState<ScanDocumentType>("INVOICE");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // L'objet URL du fichier courant est liberee lors du remplacement ou du demontage.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function onFilePicked(e: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const picked = e.target.files?.[0] ?? null;
    if (!picked) return;
    if (!ACCEPTED.includes(picked.type)) {
      setError("Format non pris en charge : utilisez une photo JPEG, PNG ou WEBP.");
      e.target.value = "";
      return;
    }
    if (picked.size > MAX_BYTES) {
      setError("La photo dépasse 8 Mo. Prenez une photo plus courte ou réduisez sa taille.");
      e.target.value = "";
      return;
    }
    setFile(picked);
    // L'ancienne URL est revoquee par l'effet ci-dessus quand previewUrl change.
    setPreviewUrl(URL.createObjectURL(picked));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!file) {
      setError("Prenez d'abord une photo du document.");
      return;
    }
    setLoading(true);
    try {
      const form = new FormData();
      form.append("file", file, file.name);
      const uploaded = await apiUpload<UploadResponse>("/scans/upload", form);
      // Le serveur a valide le fichier : on cree maintenant l'entete du scan.
      const scan = await api<ScanView>("/stock/scans", {
        method: "POST",
        body: { documentType, documentUrl: uploaded.documentUrl },
      });
      router.push(`/stock/scans/${scan.id}`);
      router.refresh();
      return;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Le téléversement a échoué. Réessayez.");
    }
    setLoading(false);
  }

  return (
    <Card>
      <CardTitle action={<span className="text-xs text-slate-500">JPEG, PNG ou WEBP · 8 Mo max</span>}>
        Nouveau scan
      </CardTitle>

      <form onSubmit={onSubmit} className="space-y-4">
        <Field id="documentType" label="Type de document" required>
          <select
            id="documentType"
            value={documentType}
            onChange={(e) => setDocumentType(e.target.value as ScanDocumentType)}
            className={inputClass}
          >
            {(Object.keys(SCAN_DOCUMENT_TYPE_LABELS) as ScanDocumentType[]).map((t) => (
              <option key={t} value={t}>
                {SCAN_DOCUMENT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>

        {/* Deux entrees distinctes : l'une force l'appareil photo, l'autre ouvre la gallerie. */}
        <input
          ref={cameraInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="sr-only"
          onChange={onFilePicked}
          aria-label="Prendre une photo du document"
        />
        <input
          ref={galleryInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={onFilePicked}
          aria-label="Choisir une image déjà enregistrée"
        />

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" variant="secondary" onClick={() => cameraInput.current?.click()}>
            Photographier
          </Button>
          <Button type="button" variant="secondary" onClick={() => galleryInput.current?.click()}>
            Parcourir mes photos
          </Button>
        </div>

        {previewUrl && file ? (
          <figure className="space-y-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- apercu d'un blob local, pas de route optimisee Next */}
            <img
              src={previewUrl}
              alt={`Aperçu du document : ${file.name}`}
              className="max-h-72 rounded-lg border border-slate-200 object-contain"
            />
            <figcaption className="text-xs text-slate-500">
              {file.name} · {(file.size / 1024).toFixed(0)} Ko
            </figcaption>
          </figure>
        ) : (
          <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
            Aucune photo pour l&apos;instant. Photographiez la facture ou le bon de livraison posé à plat, bien éclairé.
          </p>
        )}

        {error && <Alert tone="error">{error}</Alert>}
        {!online && <Alert tone="warning">Le téléversement nécessite une connexion internet.</Alert>}

        <Button type="submit" loading={loading} disabled={!online || !file}>
          Envoyer le document
        </Button>
      </form>
    </Card>
  );
}
