import bcrypt from 'bcryptjs';

/**
 * Hachage des mots de passe avec bcrypt : algorithme volontairement lent et
 * sale (un "sel" aleatoire different par mot de passe), ce qui rend inutile une
 * table de mots de passe precalcules en cas de fuite de la base.
 * Port fidele de backend/src/auth/password.service.ts.
 */

/** 12 tours = environ 0,2 s par hachage : imperceptible a la connexion, couteux pour un attaquant. */
const COST = 12;

/** Empreinte factice : on compare quand meme quand l'e-mail est inconnu, pour que la duree
 *  de reponse ne revele pas si un compte existe. */
const DUMMY_HASH = bcrypt.hashSync('compte-inexistant', COST);

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

export function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  return bcrypt.compare(plain, hash ?? DUMMY_HASH);
}
