/**
 * Genere un mot de passe provisoire robuste dans le navigateur (crypto.getRandomValues,
 * pas Math.random qui est previsible). Sans caracteres ambigus (0/O, 1/l) pour le dicter.
 */
export function generateTemporaryPassword(length = 14): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = letters + digits;
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => all[b % all.length]);
  // Melange garanti de lettres et de chiffres : plus solide, meme si le serveur n'exige que 8 caracteres.
  chars[0] = letters[bytes[0] % letters.length];
  chars[1] = digits[bytes[1] % digits.length];
  return chars.join("");
}
