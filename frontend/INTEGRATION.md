# Guide d'intégration pour l'équipe (modules 2 à 6)

Le module 1 fournit l'authentification, les permissions, l'isolation par organisation,
l'historique et les paramètres. Ce guide explique comment **protéger vos API et vos pages**
sans rien réinventer.

## 0. Votre point de départ

Chaque module a déjà sa page dans l'application. Elle est protégée et figure dans le menu et
sur la page d'accueil, mais elle est **vide** : seul le titre du module s'affiche. À vous
d'ajouter votre contenu.

| Membre | Module | Page à remplacer (frontend) | Dossier backend à créer | Accès (au moins une permission) |
|---|---|---|---|---|
| 2 | Inventaire et ingrédients | `src/app/(app)/stock/page.tsx` | `src/stock/` | `stock.read` |
| 3 | Production et recettes | `src/app/(app)/production/page.tsx` | `src/production/` | `menu.manage`, `menu.suspend` |
| 4 | Commandes et expérience client (**intégré**, voir 0 bis) | `src/app/(app)/commandes/page.tsx` | `src/orders/` | `orders.take`, `orders.kitchen`, `delivery.handle` |
| 5 | Marketplace et achats | `src/app/(app)/marketplace/page.tsx` | `src/marketplace/` | `purchase.*`, `supplier.catalog.manage` |
| 6 | Finance, reporting et IA décisionnelle | `src/app/(app)/finance/page.tsx` | `src/finance/` | `analytics.view`, `payments.record`, `supplier.payments.manage` |

- Titre, sous-titre, icône et permissions d'accès de chaque module sont regroupés dans
  `frontend/src/lib/modules.ts`, qui alimente le menu et les tuiles de l'accueil.
  Modifiez **votre** entrée si besoin.
- Les sous-pages se créent dans votre dossier (ex. `stock/[id]/page.tsx`, `stock/nouveau/page.tsx`).
  Elles sont automatiquement protégées par le layout et le proxy.
- **Travaillez sur une branche** (`git checkout -b module-stock`) et proposez vos
  changements par une Pull Request. Évitez de modifier les fichiers du module 1 sans en parler :
  `common/`, `auth/`, `users/`, `components/ui/`…

> Règle d'or : **l'organisation vient toujours de la session**, jamais d'un paramètre envoyé
> par le client. Filtrez *chaque* requête avec `auth.organizationId`.

---

## 0 bis. Exemple complet : le module Commandes (membre 4)

Le module 4 est intégré et sert de **modèle** aux autres modules :

| Élément | Fichier |
|---|---|
| Collections (`orders`, `order_counters`) | `backend/src/orders/order.schema.ts` |
| États de commande et permission requise par action | `backend/src/orders/order-state.ts` |
| Validation des données reçues | `backend/src/orders/dto/` |
| Logique métier, filtrée par `organizationId` | `backend/src/orders/orders.service.ts` |
| Routes publiques (client sans compte) et routes du personnel | `backend/src/app/api/public/...` et `backend/src/app/api/orders/...` |
| Tests | `backend/src/orders/orders.spec.ts`, `backend/test/orders.e2e-spec.ts` |
| Écrans | `frontend/src/components/orders/`, pages `/commandes`, `/m/[slug]`, `/suivi/[token]` |

| Méthode et chemin | Accès | Action |
|---|---|---|
| `GET /api/public/menus/:slug` | public, limité en débit | menu du restaurant (simulé en attendant les modules 2 et 3) |
| `POST /api/public/menus/:slug/orders` | public, limité en débit | commande sans compte : prix recalculés par le serveur, clé d'idempotence, numéro du jour |
| `GET /api/public/orders/:trackingToken` | public, limité en débit | suivi privé (sans téléphone ni paiements) |
| `GET /api/orders` | caisse, cuisine, livraison ou encaissement | file filtrée par organisation et par métier |
| `GET /api/orders/:id` | idem | détail |
| `POST /api/orders/:id/transitions` | permission propre à chaque action | accepter, refuser, préparer, prête, annuler, remettre (code de retrait), livrer |
| `POST /api/orders/:id/payments` | `payments.record` | encaissement en espèces ou correction motivée |
| `POST /api/orders/:id/incidents` et `/incidents/:id/resolve` | caisse, cuisine ou livraison | incident et résolution |

Choix techniques du module :
- Chaque commande a un champ `version`. Une modification n'est écrite que si la version n'a
  pas changé : deux personnes qui agissent en même temps ne s'écrasent pas, la seconde
  reçoit un 409.
- Le code de retrait est signé (`PICKUP_QR_SECRET`). Seule son empreinte est stockée, et elle
  est effacée à la remise : le code est à usage unique.
- Chaque restaurant a un `slug` (ex. `le-jasmin`) pour son adresse publique `/m/le-jasmin`.

## 1. Données disponibles sur l'utilisateur connecté

### Côté backend : `AuthContext`

Défini dans `backend/src/common/auth-context.ts`. Il est recalculé à chaque requête à partir de
la base.

| Champ | Type | Exemple |
|---|---|---|
| `userId` | uuid | identifiant de la personne |
| `email`, `firstName`, `lastName` | string | |
| `isPlatformAdmin` | boolean | vrai seulement pour l'admin technique |
| `role` | `PATRON` · `CHEF` · `CAISSIER` · `LIVREUR` · `FOURNISSEUR` · `ADMIN_TECH` · `null` | rôle **dans l'organisation active** |
| `membershipId` | uuid · null | affectation active |
| `organizationId` | uuid · null | **à utiliser pour filtrer vos données** |
| `organizationName` | string · null | |
| `organizationType` | `RESTAURANT` · `SUPPLIER` · null | |
| `permissions` | string[] | permissions effectives : rôle + délégations |
| `mustChangePassword` | boolean | déjà bloqué par le serveur, vous n'avez rien à faire |
| `sessionId` | uuid | |

### Côté frontend : `MeResponse`

Défini dans `frontend/src/lib/types.ts` et renvoyé par `GET /api/auth/me`. Il contient
`user` (les mêmes champs, sans `sessionId`, plus `roleLabel`), `timezone` (le fuseau du
restaurant) et `memberships`.

## 2. Protéger une API (Next.js, route handlers)

Le backend est une application **Next.js** qui ne sert que l'API. Chaque adresse est un
fichier `route.ts` rangé dans `backend/src/app/api/`, exactement comme les pages du cours :

| Fichier | Adresse |
|---|---|
| `src/app/api/ingredients/route.ts` | `GET` / `POST /api/ingredients` |
| `src/app/api/ingredients/[id]/route.ts` | `GET` / `PATCH /api/ingredients/:id` |
| `src/app/api/ingredients/[id]/corrections/route.ts` | `POST /api/ingredients/:id/corrections` |

**Chaque handler s'écrit avec `defineRoute(...)`** (`src/lib/route.ts`). C'est cette fonction
qui fait les contrôles côté serveur :
1. limite de débit ;
2. origine de la requête (CSRF) ;
3. session ;
4. mot de passe provisoire et organisation active ;
5. permissions.

**Une route est protégée par défaut** : il faut écrire `public: true` pour l'ouvrir. Un test
automatique (`src/lib/route.spec.ts`) vérifie que **tous** les `route.ts` utilisent
`defineRoute`.

```ts
// backend/src/app/api/ingredients/route.ts (exemple pour le module stock)
import { Permission } from '../../../common/permissions';
import { defineRoute, requireOrganization } from '../../../lib/route';
import { parseInput, readJson } from '../../../lib/validation';
import { CreateIngredientSchema } from '../../../stock/dto/create-ingredient.dto';
import { stockService } from '../../../stock/stock.service';

/** GET /api/ingredients */
export const GET = defineRoute({ permissions: [Permission.STOCK_READ] }, ({ auth }) => {
  const ctx = requireOrganization(auth); // 403 si aucune organisation n'est active
  return stockService.list(ctx.organizationId); // filtre OBLIGATOIRE
});

/** POST /api/ingredients (201 automatique pour un POST) */
export const POST = defineRoute({ permissions: [Permission.STOCK_MANAGE] }, async ({ req, auth, meta }) => {
  const dto = parseInput(CreateIngredientSchema, await readJson(req)); // validation Zod
  return stockService.create(requireOrganization(auth), dto, meta);
});
```

Avec une route dynamique, `params` contient les segments `[id]` :
`defineRoute<{ id: string }>({...}, ({ params }) => ... uuidParam(params.id) ...)`.

Options de `defineRoute` :

| Option | Effet |
|---|---|
| `permissions: [P1, P2]` | exige **toutes** les permissions listées, sinon 403 |
| `public: true` | route sans connexion (ex. menu public). À utiliser avec précaution |
| `allowWithoutOrganization: true` | rarement utile (profil, choix d'organisation) |
| `rateLimit: () => ({ name, limit, windowMs })` | limite de débit propre à la route |

Ce que reçoit le handler : `auth` (la personne connectée), `params`, `req` (la requête),
`meta` (IP et navigateur, pour l'historique). Il renvoie un objet, converti en JSON. Pour un
code HTTP précis, utilisez `json(données, 200)`.

**Une permission parmi plusieurs** (ex. caisse **ou** cuisine) : vérifiez-la dans le service,
comme `assertAny` dans `orders/orders.service.ts`.

**Historique (ACC-04)** : `auditService.record({ auth: ctx, organizationId: ctx.organizationId,
action: 'STOCK_CORRECTED', target: {...}, details: {...}, ip: meta.ip })`. Ajoutez votre code
d'action dans `audit/audit-actions.ts`.

**Ressource d'une autre organisation :** cherchez avec `{ _id: id, organizationId: ctx.organizationId }`.
Si rien n'est trouvé, renvoyez **404** (`Errors.notFound()`) plutôt que 403, pour ne pas
confirmer que l'élément existe.

**Données de deux parties (place de marché)** : une commande fournisseur est lisible par
l'organisation acheteuse **ou** vendeuse. Filtrez par exemple avec
`{ $or: [{ buyerOrganizationId: org }, { sellerOrganizationId: org }] }`.

**Erreurs :** utilisez `AppError` ou `Errors` (`common/errors.ts`). Le format est toujours
`{ statusCode, code, message, fields? }`, avec un message en français, que le frontend
affiche directement.

**Validation : avec Zod**, comme dans `users/dto/*.ts`. Utilisez `z.strictObject({...})` :
un champ inconnu fait refuser la requête. **Ne mettez jamais `organizationId` dans un
schéma** : l'organisation vient toujours de la session.

### Permissions déjà prévues pour vous

Elles sont définies dans `backend/src/common/permissions.ts`, et leur copie d'affichage se
trouve dans `frontend/src/lib/permissions.ts`.

| Permission | Patron | Chef | Caissier | Livreur | Fournisseur |
|---|---|---|---|---|---|
| `stock.read` | ✅ | ✅ | | | |
| `stock.manage` (ingrédients, inventaires) | ✅ | délégation | | | |
| `stock.adjust` (pertes, corrections) | ✅ | ✅ | | | |
| `menu.read` | ✅ | ✅ | ✅ | | |
| `menu.manage` | ✅ | | | | |
| `menu.suspend` | ✅ | ✅ | | | |
| `costs.view` (coûts matière, marges) | ✅ | délégation | ❌ | | |
| `orders.take`, `orders.cancel`, `payments.record`, `pickup.confirm` | ✅ | | ✅ | | |
| `orders.kitchen` | ✅ | ✅ | | | |
| `delivery.handle` | | | | ✅ | |
| `purchase.request` | ✅ | ✅ | | | |
| `purchase.approve` | ✅ | délégation | | | |
| `purchase.receive` | ✅ | délégation | délégation | | |
| `analytics.view` | ✅ | | | | |
| `supplier.catalog.manage`, `supplier.orders.manage`, `supplier.payments.manage` | | | | | ✅ |

**Besoin d'une nouvelle permission ?**

1. Ajoutez-la dans `Permission`.
2. Ajoutez-la aux rôles concernés dans `ROLE_PERMISSIONS`, ou dans `DELEGABLE_PERMISSIONS` si
   c'est une délégation.
3. Recopiez-la dans `frontend/src/lib/permissions.ts`. Si c'est une délégation, ajoutez aussi
   son libellé dans `frontend/src/lib/labels.ts`.
4. Lancez `npm test` : les tests de `permissions.spec.ts` vérifient qu'aucune délégation ne
   donne de droit d'administration.

## 3. Ajouter vos collections (MongoDB / Mongoose)

1. Décrivez votre collection dans un fichier `*.schema.ts` (voir `users/membership.schema.ts`) :

   ```ts
   import { Schema, Types } from 'mongoose';
   import { baseOptions, uuidId } from '../database/schema-helpers.js';

   export interface Ingredient {
     _id: string;
     organizationId: string; // OBLIGATOIRE : isolation entre restaurants
     name: string;
     unit: 'g' | 'mL' | 'piece';
     threshold: Types.Decimal128; // quantites et montants : Decimal128 (RG-03)
     createdAt: Date;
     updatedAt: Date;
   }

   export const IngredientSchema = new Schema<Ingredient>(
     {
       _id: uuidId, // identifiant non previsible
       organizationId: { type: String, required: true, index: true },
       name: { type: String, required: true, maxlength: 120 },
       unit: { type: String, enum: ['g', 'mL', 'piece'], required: true },
       threshold: { type: Schema.Types.Decimal128, required: true },
     },
     { ...baseOptions, collection: 'ingredients' },
   );
   ```

2. Déclarez le modèle dans votre dossier, avec le même mécanisme que `database/models.ts` :
   `export const IngredientModel = defineModel<Ingredient>('Ingredient', IngredientSchema);`
3. Utilisez-le dans votre service : `IngredientModel.find(...)`. Les routes appellent déjà
   `connectDb()` via `defineRoute`.
4. Filtrez **chaque** requête par organisation :
   `IngredientModel.find({ organizationId: ctx.organizationId })`. Pour lire ou modifier un
   élément : `findOne({ _id: id, organizationId: ctx.organizationId })`. N'utilisez jamais
   `findById(id)` seul.
5. Ajoutez votre modèle à `ALL_MODELS` dans `database/models.ts` : le seed et les tests
   créeront ses index et videront sa collection.

Les collections et les index sont créés automatiquement au démarrage : il n'y a pas de
migration à écrire. Pour une recherche texte, utilisez `searchRegex()` de
`database/schema-helpers.ts`, qui neutralise les caractères spéciaux.

**Pas de transaction sur plusieurs documents** (installation MongoDB simple) : pour un stock,
préférez une mise à jour **atomique conditionnelle** sur un seul document, par exemple
`updateOne({ _id, organizationId, available: { $gte: qty } }, { $inc: { available: -qty } })`.
Si aucune ligne n'est modifiée, c'est que le stock était insuffisant (NFR-03, deux commandes
sur la dernière portion).
## 4. Paramètres du restaurant

Importez `settingsService` (`settings/settings.service.ts`) et appelez :

```ts
const s = await settingsService.getForOrganization(ctx.organizationId);
// s.currency, s.currencyDecimals, s.timezone, s.openingHours, s.serviceModes,
// s.deliveryFee (chaîne décimale, ex. "4.500"), s.pendingOrderTimeoutMinutes
```

## 5. Protéger une page (Next.js)

Les pages connectées vont dans `frontend/src/app/(app)/…`. Elles reçoivent automatiquement
l'App Shell et la redirection vers `/connexion`.

```tsx
// frontend/src/app/(app)/stock/page.tsx
import { Forbidden, PageHeader } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";

export default async function StockPage() {
  const me = await requireMe(); // session obligatoire (sinon redirection)
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />; // affichage seulement
  const data = await apiGet<Ingredient[]>("/ingredients"); // le backend revérifie tout
  if (!data) return <Forbidden />;
  return <PageHeader title="Stock" />;
}
```

Dans un **composant client** (formulaire, bouton), appelez l'API avec `api()` :

```tsx
"use client";
import { api, ApiError } from "@/lib/api-client";

try {
  await api("/ingredients", { method: "POST", body: values });
} catch (err) {
  if (err instanceof ApiError) {
    setErrors(err.fields); // erreurs par champ venant du serveur
    setMessage(err.message); // message en français
  }
}
```

`api()` gère déjà le mode hors ligne (message clair), les sessions expirées (redirection) et le
mot de passe provisoire.

**Menu** : votre module y est déjà, via `frontend/src/lib/modules.ts`. Sur téléphone, la barre
du bas montre 4 entrées et un bouton « Plus » qui ouvre la liste complète.

**Composants réutilisables** dans `frontend/src/components/ui` :

- `Button` et `LinkButton`, avec un état `loading` contre le double clic ;
- `Field` et `fieldA11y` (libellé, aide, erreur accessible), `inputClass` ;
- `Card`, `Badge` (texte et icône, pas seulement une couleur) ;
- `EmptyState`, `Alert`, `PageHeader`, `StatCard`, `Forbidden` ;
- `Pagination`, `ConfirmDialog` ;
- le hook `useOnlineStatus()`.

**Proxy** : les chemins des 5 modules sont déjà listés dans `matcher` de `frontend/src/proxy.ts`
(redirection immédiate vers `/connexion` sans cookie). Ce n'est qu'un confort : la vraie
protection reste le backend.

## 6. PWA et données sensibles

`public/sw.js` ne met **jamais** en cache `/api/*` ni les pages HTML. Si votre module a besoin
de données consultables hors ligne (le menu public, par exemple), discutons-en avant : il faut
choisir une stratégie par type de données et ne jamais cacher de données privées.

## 7. Service OCR interne (étape 7)

`ocr-service/` est un microservice **Python/FastAPI** séparé qui reconnaît les
photos de factures et bons de livraison. Il renvoie un **brouillon** ; il ne
touche jamais à la base et n'a aucun droit d'écrire du stock.

### Déclenchement

- `ScansService.create()` appelle l'OCR **en tâche de fond** après la création
  du scan : la réponse HTTP n'attend pas la reconnaissance.
- L'écriture du brouillon est **conditionnelle au statut `PENDING`** (`WHERE
  status = 'PENDING'`) : un scan confirmé ou rejeté entre-temps n'est jamais
  modifié.
- En cas d'échec : statut `FAILED` + `errorMessage`, et l'opérateur saisit à la
  main (les endpoints `draft`, `confirm` et `reject` acceptent `FAILED`).
- Bouton « Relancer l'OCR » → `POST /stock/scans/:id/ocr` (permission
  `stock.adjust`, audit `AI_SCAN_OCR_RETRIED`).

### Variables d'environnement

| Variable | Côté | Rôle |
|---|---|---|
| `OCR_SERVICE_URL` | backend | URL du service (défaut `http://127.0.0.1:8001`). **Vide = OCR coupé**, saisie manuelle assumée. |
| `OCR_SERVICE_KEY` | backend | Envoyée dans l'en-tête `X-OCR-Key` si définie. |
| `OCR_TIMEOUT_MS` | backend | Délai max d'appel (défaut 30 000 ms). |
| `UPLOAD_DIR` | backend **et** frontend | Dossier des scans partagé : le relai Next.js écrit, le backend lit. **Les deux doivent pointer sur le même chemin en production.** |
| `OCR_API_KEY` | ocr-service | Si définie, exige la même valeur dans `X-OCR-Key`. |

### Sécurité

- Le service écoute sur `127.0.0.1` et n'a **pas** d'authentification métier :
  ne jamais exposer son port publiquement.
- Le backend re-valide le chemin du fichier côté serveur (`/fichiers/scans/
  <orgId>/<uuid>.<ext>`) avant de le lire : le client n'est jamais cru.
- La réponse du service est **re-validée** par `parseOcrResponse()`
  (`src/stock/ocr-client.ts`) avant d'atteindre la base : unités hors famille
  (`g/kg/ml/L/piece`) écartées, nombres non finis ou négatifs écartés, champs
  tronqués aux tailles de colonnes.

### Ce que l'OCR ne fera jamais (règles produit)

- Convertir masse↔volume : si le brouillon porte « 2 L » et que l'ingrédient
  est en kg, la conversion **refuse** (règle produit, pas un bug).
- Créer un lot ou un mouvement : seule la confirmation humaine (`stock.manage`)
  le fait, dans `ScansService.confirm()`.

Pour démarrer et tester le service : `ocr-service/README.md`.
Voir aussi `ocr-service/tests/` (parsing + test d'intégration Tesseract).

## 8. Points à décider ensemble

- Validez ensemble les noms des permissions et la matrice ci-dessus. Le cahier dit que le chef a
  les coûts et achats « selon délégation ».
- Inscription des fournisseurs (FOU-01, B2B-01) : **faite par le module 1** (`/inscription-fournisseur`,
  route `POST /api/public/supplier-registrations`). Le profil saisi (zones desservies, modes de
  paiement) est dans `organizations.supplierProfile`. Le module 5 peut l'enrichir et gère le
  catalogue.
- Comptes clients (commande en ligne) : module 4 (Commandes) ?
- Permissions propres à la finance (dépenses, caisse) : le module 6 pourra en ajouter
  (ex. `finance.manage`) en suivant la procédure ci-dessus.
- Codes d'action de l'historique pour ACC-04 : prix, corrections de stock, annulations,
  remboursements.
