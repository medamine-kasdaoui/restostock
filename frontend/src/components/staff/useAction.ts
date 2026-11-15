"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError } from "@/lib/api-client";

/** Lance une action de l'API, affiche son erreur (et celles par champ), puis rafraichit la page serveur. */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const result = await action();
      router.refresh();
      return result;
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.message);
        setFields(e.fields);
      } else {
        setError("Une erreur est survenue. Réessayez.");
      }
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, fields, run, setError };
}
