import mongoose, { type ClientSession } from 'mongoose';
import { connectDb } from '../lib/db';

/**
 * Transactions MongoDB (replica set requis).
 *
 * Les transactions MongoDB utilisent l'isolation par snapshot : deux
 * transactions concurrentes qui ecrivent le meme document provoquent un
 * WriteConflict, et `withTransaction` REJOUE toute la fonction avec des
 * lectures fraiches. C'est l'equivalent d'un verrou pessimiste + relecture :
 * deux confirmations simultanees ou deux sorties simultanees sont
 * serialisees, la seconde voit l'etat mis a jour et est refusee avec le
 * message metier attendu.
 *
 * TOUTES les requetes internes a `fn` doivent recevoir `session` (via
 * `.session(session)`) : sans cela, la requete sort de la transaction et
 * l'atomicite (lot + mouvement, idempotence, journal) est perdue.
 */
/**
 * Reconnait une erreur d'index unique MongoDB (code 11000). Presente aussi
 * sous `cause` ou `driverError` selon la couche qui remonte l'erreur.
 * Usage : deux requetes concurrentes tentent la meme creation ; l'index unique
 * tranche, et le service convertit la collision en message metier clair.
 */
export function isDuplicateKey(e: unknown): boolean {
  const err = e as { code?: number; cause?: { code?: number }; driverError?: { code?: number } };
  return err?.code === 11000 || err?.cause?.code === 11000 || err?.driverError?.code === 11000;
}

export async function withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  await connectDb();
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    // withTransaction rejoue `fn` en cas de WriteConflict : seule la derniere
    // execution (celle qui a reussi) fournit le resultat conserve.
    return result as T;
  } finally {
    await session.endSession();
  }
}
