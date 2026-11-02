# RestoStock AI — Module 1 : authentification et administration

Projet d'équipe (6 membres). Ce dépôt contient le **module 1** : connexion et déconnexion,
comptes (administrateurs, employés, fournisseurs), rôles et permissions, tableau de bord
administratif, historique des actions et paramètres du restaurant.

Les modules inventaire (2), production et recettes (3), commandes (4), marketplace (5) et
finance (6) sont développés par les autres membres. Ils s'appuient sur ce module : voir [INTEGRATION.md](INTEGRATION.md).

---

## 1. Architecture en bref

```
navigateur / téléphone (PWA)
        │  pages + /api/*  (une seule adresse : http://localhost:3000)
        ▼
frontend/  Next.js 16 (App Router, React 19, TypeScript, Tailwind CSS 4)
        │  /api/* est relayé (rewrites) vers ↓
        ▼
backend-next/ Next.js 16 (route handlers src/app/api, port 4200) : sécurité, règles métier, validation
        │  Mongoose
        ▼
MongoDB local (replica set « rs0 », port 27017) : base « restostock »
```

Le **replica set est obligatoire** : les opérations critiques (lot + mouvement d'un même
flux) sont écrites dans une **transaction MongoDB** qui n'existe que sur un replica set.

**Pourquoi un serveur API séparé ?** C'est le choix du cahier des charges (chapitre 13)
et de l'équipe : un backend unique et modulaire, où chaque membre ajoute son module.
Next.js s'occupe de l'interface et relaie les appels `/api` vers l'API (backend-next). Le navigateur ne
parle donc qu'à une seule adresse : le cookie de session fonctionne sans configuration CORS,
et le Service Worker peut facilement exclure `/api` du cache.

**Plusieurs restaurants, sans limite.** Chaque restaurant (et chaque fournisseur) est une
*organisation*. Chaque personne y est rattachée avec un rôle (table `memberships`). Toutes
les requêtes sont filtrées par l'organisation de la session : un patron ne voit et ne
modifie que l'équipe de **son** restaurant. Rien dans le code ne limite le nombre de
restaurants. La liste des organisations est paginée et propose recherche et filtres.

## 2. Prérequis

- Node.js 20.9 ou plus récent (`node -v`)
- MongoDB 7 ou plus récent avec **replica set** (transactions obligatoires).
  Sur ce poste (Homebrew) : `brew install mongodb-community` (déjà installé).

## 3. Installation (première fois)

**0. Récupérer le code.** Le projet est réparti sur deux dépôts GitHub, à cloner **côte à
côte** dans un même dossier (les commandes ci-dessous supposent les noms `backend` et `frontend`) :

```bash
mkdir restostock
cd restostock
git clone https://github.com/youssef1888/restostock-backend.git backend
git clone https://github.com/youssef1888/restostock-frontend.git frontend
```

Ce README et [INTEGRATION.md](INTEGRATION.md) sont identiques dans les deux dépôts.

**1. Démarrer MongoDB avec le replica set** : sur ce poste, `mongod` est géré par launchd
(Homebrew). Le replica set `rs0` est déjà déclaré dans `/opt/homebrew/etc/mongod.conf` :

```bash
brew services start mongodb-community   # ou : launchctl kickstart -k gui/$(id -u)/homebrew.mxcl.mongodb-community
```

À refaire à chaque session de travail si le service n'est pas en démarrage automatique.
Si le replica set n'est pas encore initié (une seule fois sur une machine neuve) :

```bash
mongosh --eval 'rs.initiate({_id:"rs0", members:[{_id:0, host:"127.0.0.1:27017"}]})'
```

Vérification rapide : `mongosh --eval 'db.hello().isWritablePrimary'` doit répondre `true`.

**2. Créer la base** : rien à faire — MongoDB crée la base `restostock` au premier
écrit (le seed, ou le premier lancement du serveur).

**3. Configurer et installer le backend** :

```bash
cd backend
cp .env.example .env
npm install
```

Ouvrir `backend/.env` et :

- vérifier `MONGODB_URI` (par défaut `mongodb://127.0.0.1:27017/restostock?replicaSet=rs0`) ;
- choisir une valeur pour `SEED_PASSWORD` (au moins 10 caractères, avec des lettres et des chiffres) :
  c'est le mot de passe des comptes de démonstration.

**4. Créer les comptes et les données de démonstration** :

```bash
npm run db:seed
```

Les **schémas Mongoose** déclarent les collections et les index uniques (e-mail, nom
d'ingrédient par restaurant, idempotence…) : ils s'appliquent automatiquement au
démarrage du serveur — aucune migration à exécuter. Le seed crée ensuite un jeu de
démonstration complet (organisations, comptes, et données de stock cohérentes :
lots, mouvements, alertes, inventaire validé). Il peut être relancé sans créer de doublons.

**5. Configurer et installer le frontend** :

```bash
cd ../frontend
cp .env.example .env.local
npm install
```

## 4. Lancer le projet

Ouvrir deux terminaux.

**Terminal 1 — API** (http://localhost:4200/api) :

```bash
cd backend-next
npm run dev
```

**Terminal 2 — interface** (http://localhost:3000) :

```bash
cd frontend
npm run dev
```

Pour tester la PWA (Service Worker actif, installation, hors ligne), utiliser la version de production :

```bash
cd frontend
npm run build
npm start
```

### Comptes de démonstration

Ce sont des données fictives. Le mot de passe de tous ces comptes est la valeur `SEED_PASSWORD` de `backend/.env` (dans l'image ci-jointe : `RestoStock2026`).

| E-mail | Mot de passe | Rôle | Organisation |
|---|---|---|---|
| admin@restostock.test | RestoStock2026 | Administrateur technique | (plateforme) |
| patron@restostock.test | RestoStock2026 | Patron | Le Jasmin (restaurant) |
| chef@restostock.test | RestoStock2026 | Chef (délégation : réception des achats) | Le Jasmin |
| caissier@restostock.test | RestoStock2026 | Caissier | Le Jasmin |
| livreur@restostock.test | RestoStock2026 | Livreur | Le Jasmin |
| fournisseur@restostock.test | RestoStock2026 | Fournisseur | Fromagerie du Cap Bon (active) |
| marche@restostock.test | RestoStock2026 | Fournisseur grossiste | — |
| boucher@restostock.test | RestoStock2026 | Fournisseur | Boucherie El Amen (**en attente** : connexion refusée tant que l'admin ne l'a pas activée) |

**Repartir d'une base vide** : supprimer la base `restostock` dans phpMyAdmin, la recréer
(étape 2), puis lancer `npm run db:seed` dans `backend/`.

## 5. Comment fonctionne le module (explication simple)

### Connexion et session

1. Le formulaire envoie l'e-mail et le mot de passe à `POST /api/auth/login`.
2. Le serveur compare le mot de passe à son **empreinte bcrypt**. Le mot de passe lui-même
   n'est jamais stocké, et une empreinte ne permet pas de retrouver le mot de passe.
3. Si c'est correct, il crée une **session** :
   - le navigateur reçoit un jeton aléatoire dans un cookie `httpOnly`, illisible par JavaScript ;
   - la base n'en garde que l'empreinte SHA-256, si bien qu'une fuite de la base ne permet pas
     de voler une session.
4. À **chaque** requête, le serveur relit la session, le compte, l'affectation et l'organisation
   en base. Désactiver un compte le coupe donc immédiatement.
5. La déconnexion révoque la session côté serveur et efface le cookie.

Protections supplémentaires :

- **Message identique** pour un mauvais mot de passe et un e-mail inconnu : on ne révèle pas
  quels comptes existent.
- **Limite de tentatives** : 5 échecs en 15 minutes par e-mail, enregistrés en base.
- **Mot de passe provisoire** : un compte créé par quelqu'un d'autre doit changer son mot de
  passe à la première connexion. Le **serveur** bloque toutes les autres routes en attendant.
- **Protection CSRF** (requête déclenchée à votre insu depuis un autre site) : cookie
  `SameSite=Lax`, et refus des modifications envoyées depuis une autre origine (`OriginGuard`).

### Rôles et permissions

Un *rôle* donne une liste de *permissions* (fichier `backend/src/common/permissions.ts`).
Chaque route protégée déclare la permission qu'elle exige :

```ts
@RequirePermission(Permission.USERS_MANAGE)
```

Le `PermissionGuard` refuse la requête (403) si la permission manque. **Masquer un bouton ne
suffit pas** : l'interface masque bien les boutons, mais c'est toujours le serveur qui décide.

| Action | Admin technique | Patron | Chef | Caissier | Livreur | Fournisseur |
|---|---|---|---|---|---|---|
| Se connecter, gérer son mot de passe | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Tableau de bord administratif | ✅ plateforme | ✅ son restaurant | ❌ | ❌ | ❌ | ❌ |
| Créer, modifier, désactiver chefs, caissiers, livreurs | ❌ | ✅ son restaurant | ❌ | ❌ | ❌ | ❌ |
| Accorder des délégations (coûts, valider ou réceptionner un achat) | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Attribuer le rôle Patron** | ✅ (seul) | ❌ | ❌ | ❌ | ❌ | ❌ |
| Créer, activer, suspendre restaurants et fournisseurs | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Historique | ✅ actions plateforme | ✅ son restaurant | ❌ | ❌ | ❌ | ❌ |
| Paramètres du restaurant | ❌ | ✅ modifier | lecture | lecture | ❌ | ❌ |

Protection du rôle administrateur :

- Un patron ne peut attribuer que Chef, Caissier ou Livreur.
- Personne ne peut modifier son propre rôle ou son statut.
- Le champ `isPlatformAdmin` est refusé par la validation, et `organizationId` vient toujours
  de la session.
- On ne peut pas désactiver le dernier patron actif d'un restaurant.
- L'admin technique ne voit que les comptes principaux des organisations, jamais leurs données
  internes.

### Historique (journal d'audit)

Chaque action importante enregistre une ligne dans `audit_logs` : auteur, rôle, organisation,
action, cible, date, et les modifications (avant → après). Les clés qui ressemblent à un secret
(`password`, `token`, `hash`…) sont **automatiquement masquées**. Un test vérifie qu'aucun mot
de passe n'apparaît dans la table.

### Pages

| Page | Qui | Contenu |
|---|---|---|
| `/connexion` | tous | formulaire validé, messages d'erreur clairs, avertissement hors ligne |
| `/choisir-organisation` | personne rattachée à plusieurs organisations | choix explicite du contexte |
| `/mot-de-passe` | compte avec mot de passe provisoire | changement obligatoire |
| `/admin` | patron, admin technique | tableau de bord calculé à partir de la base |
| `/admin/utilisateurs` (+ `/nouveau`, `/[id]`) | patron | liste filtrable et paginée, création, modification, désactivation, fermeture des sessions |
| `/admin/organisations` (+ `/nouvelle`, `/[id]`) | admin technique | restaurants et fournisseurs, comptes principaux, activation et suspension |
| `/admin/historique` | patron, admin technique | journal filtrable par action, texte et dates |
| `/admin/parametres` | patron | identité, fuseau, devise et arrondi, horaires, modes de service, frais de livraison, délai d'expiration des commandes |
| `/accueil` | tous | **page d'accueil** après connexion : tuiles des modules et de l'administration accessibles au rôle |
| `/stock`, `/production`, `/commandes`, `/marketplace`, `/finance` | selon permissions | pages des modules 2 à 6, prêtes à être développées par chaque membre |
| `/compte` | tous | profil, changement de mot de passe |

Notions du cours utilisées :

- **Composants serveur** : les pages chargent leurs données sur le serveur et envoient du HTML déjà rempli.
- **Composants client** (`"use client"`) : formulaires, boutons et menus, avec `useState`.
- **Props**, et composants réutilisables dans `src/components/ui`.
- **Hook personnalisé** : `useOnlineStatus`.
- **Fichiers spéciaux** : `loading.tsx` (squelette de chargement) et `error.tsx` (page d'erreur).

### App Shell et design mobile d'abord

`src/components/shell/AppShell.tsx` forme la structure fixe : en-tête et barre de navigation en
bas sur téléphone (4 entrées + bouton « Plus »), barre latérale groupée « Modules » /
« Administration » sur ordinateur (`lg:`). Seule la zone centrale change d'une
page à l'autre. Les classes Tailwind sans préfixe s'appliquent d'abord au téléphone, puis
`sm:`, `md:` et `lg:` adaptent l'affichage aux écrans plus grands. Les écrans fonctionnent dès
360 px de large.

### PWA : ce qui marche hors ligne

- **Manifest** : `src/app/manifest.ts`, servi à l'adresse `/manifest.webmanifest`. Le workshop
  utilise un fichier JSON dans `public/` ; Next 16 permet de l'écrire en TypeScript, vérifié par
  le compilateur, pour un résultat identique.
- **Icônes** : `public/icons/`, dont une icône « maskable » pour Android. Pour les régénérer :
  `npm run icons`.
- **Service Worker** : `public/sw.js`, enregistré par `RegisterSW.tsx` (comme dans le workshop).

| Contenu | Stratégie | Raison |
|---|---|---|
| `/api/auth/*` | **Network Only**, jamais en cache | l'authentification nécessite le serveur |
| mutations (POST, PUT, PATCH, DELETE) | **Network Only**, synchronisées depuis IndexedDB avec clé d'idempotence | évite les doublons et valide les permissions au serveur |
| `GET /api/*` privé | **Network First**, cache local limité à 12 h | consultation hors ligne des dernières données chargées |
| `GET /api/public/menus/:slug` | **Network First**, copie de secours en cache | menu public consultable hors ligne, actualisé dès que le réseau revient |
| Pages HTML privées et réponses RSC | **Network First**, cache local limité à 12 h | consultation hors ligne des écrans récemment visités |
| `/m/:slug` (menu public) | **Network First**, dernier menu visité en secours | permet de rouvrir le menu chargé précédemment |
| `/_next/static/*`, icônes | **Cache First** | fichiers versionnés, jamais périmés |
| manifest | **Stale-While-Revalidate** | réponse immédiate, mise à jour en arrière-plan |

Hors ligne, les écrans de gestion visités récemment affichent leur dernière copie et les formulaires
compatibles peuvent mettre une mutation en attente dans une file IndexedDB. Les écritures sont
rejouées une par une avec une clé d'idempotence lorsqu'une session valide retrouve le réseau ; les
erreurs de validation ou les résultats incertains sont présentés pour vérification, jamais rejoués
à l'aveugle. Les écrans privés et leurs lectures API sont conservés localement pendant 12 heures
maximum ; ce cache est supprimé à la déconnexion, au changement de compte/organisation ou après une
session expirée. Les opérations en attente restent liées au compte et à l'organisation qui les ont
créées jusqu'à leur synchronisation ou suppression. Les secrets d'authentification ne sont jamais
mis en attente. Le menu public reste consultable ; son panier est conservé dans `localStorage`, et
une commande confirmée hors ligne attend dans la file avec ses coordonnées jusqu'à son envoi ou sa
suppression. Le client voit clairement qu'elle n'a pas encore été reçue par le restaurant.

En développement (`npm run dev`), le Service Worker est désactivé, sinon les fichiers en cache
masqueraient vos modifications. On peut le forcer avec `NEXT_PUBLIC_ENABLE_SW=true`.

### Différences avec les exemples du cours (Next.js 16)

- `params` et `searchParams` sont des **Promise** : on écrit `const { id } = await params`.
- `middleware.ts` s'appelle désormais **`proxy.ts`**. Ici, il redirige simplement vers
  `/connexion` s'il n'y a pas de cookie. La vraie vérification est faite par le backend.
- `theme-color` se déclare dans l'export `viewport` du layout, et non plus dans `<head>`.
- Le modèle Next 16.4 active `cacheComponents` ; nous l'avons **désactivé**. Il impose des
  `<Suspense>` autour de chaque lecture de session, notion hors du cours, et des pages
  d'administration ne doivent de toute façon pas être mises en cache.
- Le backend (backend-next, Next.js) utilise **Vitest** pour les tests.

## 6. Base de données

Les données vivent dans **MongoDB** (base `restostock`), via **Mongoose** : chaque
classe de `src/**/*.schema.ts` décrit une collection, ses champs, ses défauts et
ses **index uniques** (ex. e-mail unique, un nom d'ingrédient par restaurant, une
seule saisie d'inventaire en cours par restaurant — index partiel).

| Collection | Contenu |
|---|---|
| `organizations` | restaurants et fournisseurs : type, nom, statut (`PENDING`, `ACTIVE`, `SUSPENDED`) et motif, coordonnées |
| `users` | identité, e-mail unique, empreinte du mot de passe, `isPlatformAdmin`, `mustChangePassword`, dernière connexion |
| `memberships` | « affectation » : une personne, une organisation, un rôle, des délégations, un statut. Une personne peut en avoir plusieurs |
| `sessions` | empreinte du jeton, affectation active, expiration, révocation, appareil, IP |
| `login_attempts` | tentatives réussies ou échouées (limitation et tableau de bord) |
| `audit_logs` | historique (sans référence forcée : une ligne survit à la suppression de sa cible) |
| `idempotency_records` | clés des opérations rejouées hors ligne ; empêche l'application deux fois d'une mutation après une réponse perdue |
| `restaurant_settings` | paramètres, un document par restaurant (`_id` = identifiant de l'organisation) |
| `stock_categories`, `ingredients`, `stock_lots`, `stock_movements`, `stock_alerts`, `inventories`, `inventory_lines`, `ai_scans` | module 2 (inventaire) — voir INTEGRATION.md §4 |

Relations (par clés, sans contrainte — le service vérifie l'appartenance à l'organisation) :

- `organizations 1─N memberships N─1 users`
- `users 1─N sessions N─1 memberships`
- `organizations 1─1 restaurant_settings`

Les identifiants sont des **UUID (chaînes)** : le contrat d'API (`/api/…/:id`) est
identique à celui du cahier des charges. Les **quantités et montants décimaux sont
stockés et retournés en chaînes** (RG-03, ex. `"12.500"`) — jamais en nombre flottant :
les calculs d'agrégation MongoDB passent par `$toDecimal`/`$toDouble` puis repassent en
chaîne. Les dates sont stockées en UTC et affichées dans le fuseau du restaurant.

## 7. Tests et vérifications

```bash
cd backend
npm test           # 47 tests unitaires : permissions, guards, validation, calcul de stock…
npm run test:e2e   # 29 tests de bout en bout sur une base MongoDB isolée (mongodb-memory-server : rien d'installé)
npm run lint
```

```bash
cd frontend
npm run lint
npm run typecheck
npm run build
```

### Ce qui a été testé

- **Tests automatiques** (52, tous réussis) :
  - connexion, cookie `httpOnly` et `SameSite`, déconnexion qui invalide la session ;
  - le jeton n'est jamais stocké en clair ;
  - même message d'erreur pour un e-mail inconnu ;
  - blocage après plusieurs échecs ;
  - fournisseur en attente refusé ;
  - choix d'organisation, sans pouvoir choisir celle d'un autre ;
  - refus 401 et 403 pour chaque rôle ;
  - CSRF ;
  - impossibilité de créer ou promouvoir un patron, champ `isPlatformAdmin` refusé, délégation interdite ;
  - **isolation entre restaurants** : un patron ne peut ni lire ni désactiver l'employé d'un autre restaurant (404) ;
  - mot de passe provisoire imposé par le serveur ;
  - désactivation qui coupe la session en cours ;
  - persistance en base (empreinte bcrypt, e-mail normalisé) ;
  - historique sans aucun mot de passe ;
  - création d'un restaurant et activation d'un fournisseur ;
  - « dernier patron » protégé ;
  - suspension d'un restaurant qui déconnecte toute son équipe ;
  - chiffres exacts du tableau de bord.
- **Navigateur** (largeur 375 px, puis 1280 px) :
  - connexion, avec les erreurs du formulaire vide ;
  - tableau de bord affichant les données réelles ;
  - création d'un employé avec délégation, puis vérification en base ;
  - désactivation avec fenêtre de confirmation ;
  - paramètres : erreur sur un horaire incohérent, puis enregistrement avec `4,5` converti en `4.500` ;
  - liste des organisations en tant qu'admin technique.
- **PWA**, dans Chrome piloté automatiquement par un script, avec la version de production :
  - le Service Worker est actif ;
  - les pages et réponses de gestion visitées restent lisibles hors ligne ;
  - les mutations mises en attente sont synchronisées avec une clé d'idempotence ;
  - serveur arrêté : les pages privées déjà visitées s'affichent en lecture seule ; une page sans copie montre « Connexion internet requise » ;
  - l'authentification et les mutations échouent proprement hors ligne ; un GET utilise sa copie locale si elle existe ;
  - en-têtes de sécurité et de cache du `sw.js` présents.

### Ce qui reste à vérifier

- **Installation réelle sur un téléphone** (Android ou iOS) : il faut du HTTPS sur un vrai
  domaine, ou un tunnel. À faire au moment du déploiement.
- Vérification visuelle de la PWA dans Chrome DevTools → Application → Manifest / Service
  Workers (l'installabilité y est indiquée), à faire vous-même avant la soutenance.
- Lecteur d'écran et navigation au clavier : les libellés, le focus visible et l'attribut
  `aria-invalid` sont en place, mais aucun audit complet (Lighthouse ou lecteur d'écran) n'a
  encore été fait.
- Les filtres de dates de l'historique utilisent des journées en UTC, ce qui peut donner un
  décalage d'une heure en bordure de journée par rapport au fuseau du restaurant.
- La mise en production n'est pas faite : HTTPS, `COOKIE_SECURE=true`, sauvegardes et
  séparation des environnements restent à préparer.

## 8. Hors périmètre (à coordonner)

- Auto-inscription des fournisseurs (FOU-01) : module 4. Ici, l'admin technique crée et active
  les fournisseurs (B2B-01).
- Comptes clients (commande en ligne) : module commandes.
- Tables et QR, créneaux : module commandes. Les paramètres exposent déjà la devise, les
  horaires, les modes de service, les frais de livraison et le délai d'expiration.
- « Mot de passe oublié » par e-mail : il faudrait un service d'envoi d'e-mails. Non demandé,
  à discuter.
