/**
 * Validation du parametre `next` (retour apres connexion / inscription).
 * Seul un chemin LOCAL commence par « / » et ne contient pas « // » apres :
 * on refuse toute redirection externe (https://evil.example, //evil.example,
 * javascript:, \\evil) pour ne pas ouvrir une redirection ouverte (CWE-601).
 */
export function safeNextPath(value: string | string[] | undefined | null, fallback: string): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(trimmed)) return fallback; // /javascript:...
  return trimmed;
}
