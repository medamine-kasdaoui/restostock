/**
 * Utilitaires de typage pour Mongoose.
 *
 * ATTENTION : ne JAMAIS etaler (`{...doc}`) un document hydrate Mongoose :
 * cela expose les cles internes `$__` et `_doc` a la place des champs. Passez
 * par `plain(doc)` (champs + virtual `id` grace a `toObject: { virtuals: true }`
 * declare sur tous les schemas).
 */
export function plain<T>(doc: T): T {
  return (doc as unknown as { toObject(): T }).toObject();
}
