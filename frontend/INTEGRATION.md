# Guide d'intégration pour l'équipe (modules 2 à 6)

Le module 1 fournit l'authentification, les permissions, l'isolation par organisation,
l'historique et les paramètres. Ce guide explique comment **protéger vos API et vos pages**
sans rien réinventer.

## 0. Votre point de départ

Chaque module a déjà sa page dans l'application. Elle est protégée, figure dans le menu et
sur la page d'accueil, et affiche pour l'instant « En cours de développement ». Vous n'avez
qu'à remplacer son contenu.

| Membre | Module | Page à remplacer (frontend) | Dossier backend à créer | Accès (au moins une permission) |
|---|---|---|---|---|
| 2 | Inventaire et ingrédients | `src/app/(app)/stock/page.tsx` | `src/stock/` | `stock.read` |
| 3 | Production et recettes | `src/app/(app)/production/page.tsx` | `src/production/` | `menu.manage`, `menu.suspend` |
| 4 | Commandes et expérience client | `src/app/(app)/commandes/page.tsx` | `src/orders/` | `orders.take`, `orders.kitchen`, `delivery.handle` |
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

## 2. Protéger une API (NestJS)

**Tout est protégé par défaut.** Les guards globaux (`SessionGuard` puis `PermissionGuard`)
s'appliquent à **toutes** les routes, y compris les vôtres. Une route sans décorateur exige
donc déjà une session valide et une organisation active.

```ts
// backend/src/stock/stock.controller.ts (exemple pour le module stock)
import { Body, Controller, Get, Post } from '@nestjs/common';
import type { AuthContext } from '../common/auth-context.js';
import { CurrentAuth, requireOrganization, RequirePermission } from '../common/decorators.js';
import { Permission } from '../common/permissions.js';
import { AuditService } from '../audit/audit.service.js';

@Controller('ingredients')
export class IngredientsController {
  constructor(private readonly service: IngredientsService, private readonly audit: AuditService) {}

  @Get()
  @RequirePermission(Permission.STOCK_READ)
  list(@CurrentAuth() auth: AuthContext) {
    const ctx = requireOrganization(auth); // 403 si aucune organisation n'est active
    return this.service.findAll(ctx.organizationId); // filtre OBLIGATOIRE
  }

  @Post(':id/corrections')
  @RequirePermission(Permission.STOCK_ADJUST)
  async correct(@CurrentAuth() auth: AuthContext /* , @Body() dto: CorrectionDto */) {
    const ctx = requireOrganization(auth);
    // ... votre logique, dans une transaction ...
    await this.audit.record({
      auth: ctx,
      organizationId: ctx.organizationId,
      action: 'STOCK_CORRECTED', // ajoutez-le dans audit/audit-actions.ts
      target: { type: 'INGREDIENT', id: '…', label: 'Tomates' },
      details: { quantity: { before: '2000', after: '1800' }, reason: 'Perte' },
    });
  }
}
```

Décorateurs disponibles (`backend/src/common/decorators.ts`) :

| Décorateur | Effet |
|---|---|
| `@RequirePermission(P1, P2…)` | exige **toutes** les permissions listées, sinon 403 |
| `@CurrentAuth()` | injecte l'`AuthContext` |
| `requireOrganization(auth)` | garantit une organisation active et affine le type |
| `@Public()` | route sans connexion (ex. menu QR public). À utiliser avec précaution |
| `@AllowWithoutOrganization()` | rarement utile (profil, choix d'organisation) |

**Ressource d'une autre organisation :** cherchez avec `{ id, organizationId: auth.organizationId }`.
Si rien n'est trouvé, renvoyez **404** (`Errors.notFound()`) plutôt que 403, pour ne pas
confirmer que l'élément existe.

**Données de deux parties (place de marché)** : une commande fournisseur est lisible par
l'organisation acheteuse **ou** vendeuse. Écrivez par exemple
`WHERE (buyerOrganizationId = :org OR sellerOrganizationId = :org)`.

**Erreurs :** utilisez `AppError` ou `Errors` (`common/errors.ts`). Le format est toujours
`{ statusCode, code, message, fields? }`, avec un message en français, que le frontend
affiche directement.

**Validation :** créez un DTO avec `class-validator`, comme `users/dto/*.ts`. Le
`ValidationPipe` global refuse les champs inconnus. **Ne mettez jamais `organizationId` dans
un DTO.**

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

## 3. Ajouter vos collections

1. Créez le schéma `backend/src/<module>/<nom>.schema.ts` :

   ```ts
   import { randomUUID } from 'node:crypto';
   import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

   @Schema({ timestamps: true, collection: 'mes_donnees', toJSON: { virtuals: true }, toObject: { virtuals: true } })
   export class MaDonnee {
     @Prop({ type: String, default: () => randomUUID() })
     _id: string;

     // OBLIGATOIRE : toute donnée métier est rattachée à une organisation (voir §2).
     @Prop({ type: String, required: true, maxlength: 36, index: true })
     organizationId: string;
     // … vos champs …
   }
   export const MaDonneeSchema = SchemaFactory.createForClass(MaDonnee);
   ```

2. Enregistrez le modèle dans le **DatabaseModule global**
   (`backend/src/database/database.module.ts`, tableau des modèles) : il devient
   injectable partout via `@InjectModel(MaDonnee.name)`, sans `MongooseModule.forFeature`.
   Une fois déclaré ici, pensez à l'exporter dans la liste des modèles si besoin.

3. Déclarez les **index uniques** sur le schéma (les index s'appliquent automatiquement
   au démarrage — aucune migration) :

   ```ts
   MaDonneeSchema.index({ organizationId: 1, nom: 1 }, { unique: true, name: 'uq_me_donnee_org_nom' });
   ```

4. Conventions de type :
   - identifiants : **UUID en chaîne** (`_id` par `randomUUID()`) — contrat d'API `:id` inchangé ;
   - quantités et montants : **chaînes décimales** (RG-03, ex. `"12.500"`) ; pour agréger,
     `$toDecimal`/`$toDouble` puis `$toString` — jamais d'arithmétique flottante stockée ;
   - dates : `Date` (UTC).

5. Écrans/écritures transactionnelles (lot + mouvement, inventaire…) : passez par
   `TransactionService.run(session => …)` et ajoutez **`.session(session)`** à TOUTES
   les requêtes internes, sinon elles sortent de la transaction.

**Documents hydratés : ne jamais les étaler** (`{ ...doc }` expose `$__`/`_doc`).
Utilisez `plain(doc)` (`src/common/mongoose.ts`) ou `doc.toObject()` — le virtual `id`
y est inclus grâce à `toObject: { virtuals: true }` déclaré sur tous les schémas.
Pour les `.lean()`, mappez `id` explicitement : `rows.map(r => ({ ...r, id: r._id }))`.

## 4. Paramètres du restaurant

Injectez `SettingsService` (module global) et appelez :

```ts
const s = await this.settings.getForOrganization(ctx.organizationId);
// s.currency, s.currencyDecimals, s.timezone, s.openingHours, s.serviceModes,
// s.deliveryFee (chaîne décimale), s.pendingOrderTimeoutMinutes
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
- Inscription en ligne des fournisseurs (FOU-01) : module 5 (Marketplace) ? Elle devra créer
  l'organisation au statut `PENDING`.
- Comptes clients (commande en ligne) : module 4 (Commandes) ?
- Permissions propres à la finance (dépenses, caisse) : le module 6 pourra en ajouter
  (ex. `finance.manage`) en suivant la procédure ci-dessus.
- Codes d'action de l'historique pour ACC-04 : prix, corrections de stock, annulations,
  remboursements.
