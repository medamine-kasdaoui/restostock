import Link from "next/link";

interface Props {
  page: number;
  pageSize: number;
  total: number;
  /** Chemin de la page et parametres de filtre a conserver. */
  basePath: string;
  params: Record<string, string | undefined>;
}

export function Pagination({ page, pageSize, total, basePath, params }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    q.set("page", String(p));
    return `${basePath}?${q.toString()}`;
  };
  const link = "inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium hover:bg-slate-50";
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-2">
      {page > 1 ? <Link className={link} href={href(page - 1)}>Précédent</Link> : <span />}
      <span className="text-sm text-slate-600">
        Page {page} sur {pages} · {total} résultat{total > 1 ? "s" : ""}
      </span>
      {page < pages ? <Link className={link} href={href(page + 1)}>Suivant</Link> : <span />}
    </nav>
  );
}
