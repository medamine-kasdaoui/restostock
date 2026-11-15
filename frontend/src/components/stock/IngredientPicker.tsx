"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api-client";
import type { Page } from "@/lib/types";
import { inputClass } from "../ui/Field";
import { BASE_UNIT_LABELS, type BaseUnit, type IngredientView } from "@/lib/stock";

const PAGE_SIZE = 8;
const DEBOUNCE_MS = 250;

interface Props {
  /** Identifiant DOM relie au <Field> (label, erreurs). */
  id: string;
  /** Ingrédient selectionne (chaîne vide = aucun). */
  value: string;
  /** Rapporte l'objet complet (unite de base, stock) a chaque selection / effacement. */
  onPick: (ingredient: IngredientView | null) => void;
  error?: string;
  /** Ingrédient a resoudre au montage (depuis une URL, par exemple). */
  initialIngredientId?: string;
}

/**
 * Recherche d'ingrédient par nom (Etape 8) : remplace le select borne a 50
 * entrees par une vraie recherche cote serveur (le backend filtre deja par nom).
 * Accessible au clavier (combobox ARIA) et utilisable au doigt (cibles 44px).
 * Seuls des resultats REELS de l'API sont proposes : aucune suggestion inventee.
 */
export function IngredientPicker({ id, value, onPick, error, initialIngredientId }: Props) {
  const [selected, setSelected] = useState<IngredientView | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<IngredientView[]>([]);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(-1);

  const listId = `${id}-listbox`;
  const inputRef = useRef<HTMLInputElement>(null);
  const reqSeq = useRef(0);
  // onPick est une reference stable : les parents passent des fonctions en ligne.
  const onPickRef = useRef(onPick);
  useEffect(() => {
    onPickRef.current = onPick;
  });

  // Resolution initiale : afficher le nom d'un ingredient deja choisi (URL...).
  useEffect(() => {
    const initial = initialIngredientId ?? value;
    if (!initial) return;
    let alive = true;
    api<IngredientView>(`/stock/ingredients/${initial}`)
      .then((ing) => {
        if (!alive) return;
        setSelected(ing);
        onPickRef.current(ing);
      })
      .catch(() => {
        // 404 (ingredient supprime) : rien a afficher, la validation bloquera.
      });
    return () => {
      alive = false;
    };
    // Resolution au montage uniquement : la suite passe par onPick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recherche avec anti-rebond ; sans texte, les premiers ingredients (utile au doigt).
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    const seq = ++reqSeq.current;
    const timer = setTimeout(() => {
      setLoading(true);
      setSearchError(null);
      api<Page<IngredientView>>(
        `/stock/ingredients?active=true&pageSize=${PAGE_SIZE}${q ? `&search=${encodeURIComponent(q)}` : ""}`,
      )
        .then((res) => {
          if (seq !== reqSeq.current) return; // reponse obsolette ignoree
          setResults(res.items);
          setTotal(res.total);
          setHighlight(-1);
        })
        .catch((err) => {
          if (seq !== reqSeq.current) return;
          setSearchError(err instanceof ApiError ? err.message : "La recherche a échoué.");
          setResults([]);
          setTotal(0);
        })
        .finally(() => {
          if (seq === reqSeq.current) setLoading(false);
        });
    }, q ? DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
  }, [open, query]);

  /** Selection : met a jour le champ, ferme la liste, remonte l'objet au parent. */
  function pick(item: IngredientView) {
    setSelected(item);
    setQuery("");
    setOpen(false);
    setHighlight(-1);
    onPickRef.current(item);
    inputRef.current?.focus();
  }

  function clear() {
    setSelected(null);
    setQuery("");
    setResults([]);
    setOpen(false);
    setHighlight(-1);
    onPickRef.current(null);
    inputRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      setHighlight(-1);
      return;
    }
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      e.preventDefault();
      return;
    }
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => (h + 1) % Math.max(results.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => (h <= 0 ? results.length - 1 : h - 1));
    } else if (e.key === "Enter" && highlight >= 0 && results[highlight]) {
      e.preventDefault(); // ne pas soumettre le formulaire parent
      pick(results[highlight]);
    }
  }

  // Texte affiche : la saisie en cours, sinon le nom de l'ingredient choisi.
  const displayValue = open ? query : (selected?.name ?? "");

  return (
    <div className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          className={`${inputClass} pr-10`}
          value={displayValue}
          placeholder="Taper pour rechercher…"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={highlight >= 0 ? `${listId}-${highlight}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            // Taper un texte different du nom choisi efface la selection.
            if (selected) {
              setSelected(null);
              onPickRef.current(null);
            }
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // Laisse le temps au clic sur une option de s'exercer avant fermeture.
            setTimeout(() => setOpen(false), 120);
          }}
          onKeyDown={onKeyDown}
        />
        {(selected || query) && (
          <button
            type="button"
            aria-label="Effacer la sélection"
            className="absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            onMouseDown={(e) => e.preventDefault() /* garde le focus sur le champ */}
            onClick={clear}
          >
            ×
          </button>
        )}
      </div>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Ingrédients"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {loading && <li className="px-3 py-2 text-sm text-slate-500">Recherche…</li>}
          {!loading && searchError && <li className="px-3 py-2 text-sm text-red-700">{searchError}</li>}
          {!loading && !searchError && results.length === 0 && (
            <li className="px-3 py-2 text-sm text-slate-600">
              {query.trim() ? (
                <>Aucun ingrédient ne correspond à « {query.trim()} ».</>
              ) : (
                <>Aucun ingrédient actif : créez d&apos;abord un ingrédient.</>
              )}
            </li>
          )}
          {!loading &&
            !searchError &&
            results.map((item, i) => (
              <li
                key={item.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === highlight}
                className={`min-h-11 cursor-pointer px-3 py-2 text-sm ${
                  i === highlight ? "bg-brand-50 text-brand-900" : "text-slate-800"
                }`}
                onMouseEnter={() => setHighlight(i)}
                // mousedown avant le blur : la selection s'exerce toujours au doigt.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(item);
                }}
              >
                <span className="font-medium">{item.name}</span>{" "}
                <span className="text-slate-500">
                  · {item.stock} {BASE_UNIT_LABELS[item.baseUnit as BaseUnit]}
                </span>
              </li>
            ))}
          {!loading && !searchError && total > results.length && (
            <li className="px-3 py-2 text-xs text-slate-500">
              {total} ingrédients au total — affinez votre recherche pour voir les autres.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
