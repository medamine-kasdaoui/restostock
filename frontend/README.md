# RestoStock AI — Module 1 : authentification et administration

Projet d'équipe (6 membres). Ce dépôt contient le **module 1** : connexion et déconnexion,
comptes (administrateurs, employés, fournisseurs), rôles et permissions, tableau de bord
administratif, historique des actions et paramètres du restaurant.

> **Nouveau dans l'équipe ?** Commencez par [GUIDE-EQUIPE.md](GUIDE-EQUIPE.md) : installation, comptes de
> démonstration, règles Git et problèmes fréquents.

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
backend/   Next.js 16 (route handlers src/app/api, port 4000) : sécurité, règles métier, validation Zod
        │  Mongoose
        ▼
MongoDB (port 27017) : base « restostock »
```

**Deux applications Next.js.** Le **frontend** (Next.js + React) affiche l'interface. Le
**backend** est une seconde application Next.js qui ne contient que l'**API** : chaque adresse
est un fichier `route.ts` (« route handler », chapitre 2 du cours), par exemple
`src/app/api/users/route.ts` pour `/api/users`. C'est le choix de l'équipe : un backend unique
et modulaire, où chaque membre ajoute ses routes et ses collections MongoDB.

Le frontend relaie les appels `/api` vers le backend, si bien que le navigateur ne parle qu'à
une seule adresse :
- le cookie de session fonctionne sans configuration CORS ;
- le Service Worker peut facilement exclure `/api` du cache.

Chaque route est déclarée avec `defineRoute(...)` (`backend/src/lib/route.ts`). Cette fonction
vérifie, côté serveur et dans cet ordre :
1. la limite de débit ;
2. l'origine de la requête (CSRF) ;
3. la session ;
4. le mot de passe provisoire et l'organisation active ;
5. les permissions.

Les données reçues sont validées avec **Zod**.

**Qui crée quels comptes ?**

| Compte | Créé par |
|---|---|
| Administrateur technique (« super admin », propriétaire de la plateforme) | le seed ; il vend l'application aux restaurants |
| Restaurant et son patron | l'admin technique. Il peut ajouter d'autres patrons, par exemple des associés ; un patron ne peut jamais en créer un |
| Chef, caissier, livreur | le patron de **son** restaurant |
| Fournisseur | **le fournisseur lui-même**, via `/inscription-fournisseur`. Son compte reste en attente jusqu'à la validation par l'admin technique (B2B-01). L'admin peut aussi en créer un directement |

**Plusieurs restaurants, sans limite.** Chaque restaurant (et chaque fournisseur) est une
*organisation*. Chaque personne y est rattachée avec un rôle (collection `memberships`). Toutes
les requêtes sont filtrées par l'organisation de la session : un patron ne voit et ne
modifie que l'équipe de **son** restaurant. Rien dans le code ne limite le nombre de
restaurants. La liste des organisations est paginée et propose recherche et filtres.

## 2. Prérequis

- Node.js 20.9 ou plus récent (`node -v`)
- MongoDB 7 (ou plus récent) installé en local. Sur Mac :

  ```bash
  brew tap mongodb/brew
  brew install mongodb-community@7.0
  brew services start mongodb-community@7.0
  ```

  Sous Windows : installer « MongoDB Community Server » depuis le site de MongoDB, en cochant
  « Install as a Service ». MongoDB Compass (interface graphique) permet de voir les données.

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

**1. Vérifier que MongoDB tourne** (installé en service, il démarre avec l'ordinateur) :

```bash
mongosh --eval "db.version()"
```

**2. La base n'a pas besoin d'être créée** : MongoDB crée la base `restostock` et ses
collections automatiquement à la première écriture.

**3. Configurer et installer le backend** :

```bash
cd backend
cp .env.example .env
npm install
```

Ouvrir `backend/.env` et :

- vérifier `MONGODB_URI` (par défaut `mongodb://127.0.0.1:27017/restostock`). Pour une base
  partagée en ligne (MongoDB Atlas), il suffit d'y mettre l'adresse fournie par Atlas ;
- les mots de passe des comptes de démonstration sont déjà prévus : `ADMIN_PASSWORD=00000000`
  pour le super admin et `SEED_PASSWORD=12345678` pour les autres comptes.

**4. Créer les comptes de démonstration** :

```bash
npm run db:seed
```

Le seed crée les index (e-mail unique, etc.) puis ajoute les comptes de démonstration.
Il peut être relancé sans créer de doublons. Avec MongoDB, il n'y a pas de migration : la
forme des documents est décrite par les schémas Mongoose (`*.schema.ts`).

**5. Configurer et installer le frontend** :

```bash
cd ../frontend
cp .env.example .env.local
npm install
```

## 4. Lancer le projet

Ouvrir deux terminaux.

**Terminal 1 — API** (http://localhost:4000/api) :

```bash
cd backend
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

Données fictives, identiques pour toute l'équipe. Relancer `npm run db:seed` remet ces mots
de passe.

| E-mail | Mot de passe | Rôle | Organisation |
|---|---|---|---|
| admin@restostock.test | `00000000` | Super admin (administrateur technique) | (plateforme) |
| patron@restostock.test | `12345678` | Patron | Le Jasmin (restaurant) |
| chef@restostock.test | `12345678` | Chef (délégation : réception des achats) | Le Jasmin |
| caissier@restostock.test | `12345678` | Caissier | Le Jasmin |
| livreur@restostock.test | `12345678` | Livreur | Le Jasmin |
| fournisseur@restostock.test | `12345678` | Fournisseur | Fromagerie du Cap Bon (active) |
| boucher@restostock.test | `12345678` | Fournisseur | Boucherie El Amen (**en attente** : connexion refusée tant que l'admin ne l'a pas activée) |

**Repartir d'une base vide** : supprimer la base puis relancer le seed :

```bash
mongosh restostock --eval "db.dropDatabase()"
```

```bash
cd backend
npm run db:seed
```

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
  `SameSite=Lax`, et refus des modifications envoyées depuis une autre origine (vérifié par `defineRoute`).

### Rôles et permissions

Un *rôle* donne une liste de *permissions* (fichier `backend/src/common/permissions.ts`).
Chaque route protégée déclare la permission qu'elle exige :

```ts
export const POST = defineRoute({ permissions: [Permission.USERS_MANAGE] }, ...)
```

`defineRoute` refuse la requête (403) si la permission manque. **Masquer un bouton ne
suffit pas** : l'interface masque bien les boutons, mais c'est toujours le serveur qui décide.

| Action | Admin technique | Patron | Chef | Caissier | Livreur | Fournisseur |
|---|---|---|---|---|---|---|
| Se connecter, gérer son mot de passe | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Tableau de bord administratif | ✅ plateforme | ✅ son restaurant | ❌ | ❌ | ❌ | ❌ |
| Créer, modifier, désactiver chefs, caissiers, livreurs | ❌ | ✅ son restaurant | ❌ | ❌ | ❌ | ❌ |
| Accorder des délégations (coûts, valider ou réceptionner un achat) | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Attribuer le rôle Patron** | ✅ (seul) | ❌ | ❌ | ❌ | ❌ | ❌ |
| Créer, activer, suspendre restaurants et fournisseurs ; valider ou refuser les inscriptions de fournisseurs | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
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
de passe n'apparaît dans la collection.

### Pages

| Page | Qui | Contenu |
|---|---|---|
| `/connexion` | tous | formulaire validé, messages d'erreur clairs, avertissement hors ligne, lien « Créer un compte fournisseur » |
| `/inscription-fournisseur` | public (sans connexion) | inscription d'un fournisseur : entreprise, zones desservies, modes de paiement, compte et mot de passe choisi. Le compte reste **en attente** jusqu'à la validation par l'admin technique (B2B-01) |
| `/choisir-organisation` | personne rattachée à plusieurs organisations | choix explicite du contexte |
| `/mot-de-passe` | compte avec mot de passe provisoire | changement obligatoire |
| `/admin` | patron, admin technique | tableau de bord calculé à partir de la base |
| `/admin/utilisateurs` (+ `/nouveau`, `/[id]`) | patron | liste filtrable et paginée, création, modification, désactivation, fermeture des sessions |
| `/admin/organisations` (+ `/nouvelle`, `/[id]`) | admin technique | restaurants et fournisseurs, comptes principaux, activation et suspension |
| `/admin/historique` | patron, admin technique | journal filtrable par action, texte et dates |
| `/admin/parametres` | patron | identité, fuseau, devise et arrondi, horaires, modes de service, frais de livraison, délai d'expiration des commandes |
| `/accueil` | tous | **page d'accueil** après connexion : tuiles des modules et de l'administration accessibles au rôle |
| `/commandes` | patron, caissier, chef, livreur | **module 4 (Rayhana)** : file des commandes par métier (à valider, cuisine, prêtes, livraison), encaissement, incidents, retrait avec code |
| `/m/<slug>` (ex. `/m/le-jasmin`) et `/suivi/<jeton>` | public | menu client et commande sans compte, puis suivi de la commande et code de retrait |
| `/stock`, `/production`, `/marketplace`, `/finance` | selon permissions | pages des modules 2, 3, 5 et 6, prêtes à être développées |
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
| `/api/*` (connexion, comptes, historique…) | **Network Only**, jamais en cache | données sensibles et toujours à jour |
| Pages HTML | **Network Only**, repli sur `/hors-ligne` | les pages d'administration contiennent des données personnelles |
| Données de navigation React (RSC) | Network Only | même raison |
| `/_next/static/*`, icônes | **Cache First** | fichiers versionnés, jamais périmés |
| manifest | **Stale-While-Revalidate** | réponse immédiate, mise à jour en arrière-plan |

Hors ligne, l'application s'ouvre, mais chaque page connectée affiche **« Connexion internet
requise »**. Un bandeau signale la coupure, et les boutons d'envoi sont désactivés avec un
message clair. **Aucune donnée administrative n'est conservée sur l'appareil.**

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
- Le backend utilise des **route handlers** (`route.ts`) : `params` y est aussi une Promise.
- `next start` force `NODE_ENV=production`. Nous utilisons donc une variable `APP_ENV`
  (`development` ou `production`) pour savoir si l'application est réellement en production.

## 6. Base de données (MongoDB)

Une **collection** MongoDB est l'équivalent d'une table, et un **document** celui d'une ligne.
Chaque collection est décrite par un **schéma Mongoose** (`backend/src/**/*.schema.ts`) qui
fixe les champs, leurs types, les valeurs par défaut et les index.

| Collection | Contenu |
|---|---|
| `organizations` | restaurants et fournisseurs : type, nom, statut (`PENDING`, `ACTIVE`, `SUSPENDED`) et motif, coordonnées. Pour un restaurant, ses **paramètres sont rangés dans le même document** (sous-document `settings`) |
| `users` | identité, e-mail unique, empreinte du mot de passe (jamais renvoyée), `isPlatformAdmin`, `mustChangePassword`, dernière connexion |
| `memberships` | « affectation » : une personne, une organisation, un rôle, des délégations, un statut. Une personne peut en avoir plusieurs |
| `sessions` | empreinte du jeton, affectation active, expiration, révocation, appareil, IP. Supprimées automatiquement à expiration (index TTL) |
| `login_attempts` | tentatives réussies ou échouées (limitation et tableau de bord), conservées 30 jours (index TTL) |
| `audit_logs` | historique ; les noms sont copiés au moment de l'action pour rester lisibles |

Références entre documents (l'équivalent des clés étrangères) :

- `memberships.userId` → `users._id`, `memberships.organizationId` → `organizations._id`
- `sessions.userId` → `users._id`, `sessions.membershipId` → `memberships._id`

Choix techniques :

- **Identifiants** : UUID aléatoires (et non l'ObjectId de MongoDB, qui contient la date de
  création et un compteur). Le cahier demande des identifiants non prévisibles.
- **Montants** : type `Decimal128`, un nombre décimal exact (jamais de virgule flottante, RG-03).
- **Dates** : stockées en UTC et affichées dans le fuseau du restaurant.
- **Jointures** : MongoDB n'a pas de JOIN. La liste des utilisateurs utilise un pipeline
  d'agrégation (`$lookup`) ; ailleurs, deux requêtes sont assemblées en mémoire.
- **Pas de transaction sur plusieurs documents** : une installation MongoDB simple ne le
  permet pas (il faudrait un « replica set »). On s'appuie donc sur des écritures atomiques
  sur un seul document (ex. : tous les paramètres en une écriture), sur des index uniques (un
  e-mail ne peut pas exister deux fois, même en cas de double clic), et sur une annulation
  manuelle si une création en plusieurs étapes échoue (compte supprimé si son affectation
  n'a pas pu être créée).

## 7. Tests et vérifications

```bash
cd backend
npm test           # 54 tests unitaires : permissions, validation, secrets, commandes, et contrôle que les 32 routes passent par defineRoute
npm run test:e2e   # 46 tests de bout en bout (module 1 + commandes) sur la base MongoDB restostock_test (MongoDB doit tourner)
npm run lint
```

```bash
cd frontend
npm run lint
npm run typecheck
npm run build
```

### Ce qui a été testé

- **Tests automatiques** (100, tous réussis) :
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
  - module Commandes : prix recalculés par le serveur, pas de doublon en cas de double clic, code de retrait à usage unique, permission par action, deux actions simultanées sans écrasement, isolation entre restaurants, encaissement et correction motivée ;
  - inscription d'un fournisseur : compte en attente, connexion refusée avant validation, impossible de s'activer soi-même ou de choisir son rôle, e-mail déjà utilisé refusé sans laisser d'organisation orpheline ;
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
  - le cache ne contient que des fichiers statiques, sans aucune entrée `/api`, `/admin` ou `/compte` ;
  - serveur arrêté : `/admin`, `/admin/utilisateurs` et `/connexion` affichent « Connexion internet requise », sans aucune donnée personnelle ;
  - `/api` échoue proprement hors ligne ;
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

- Comptes clients (commande en ligne) : module commandes.
- Tables et QR, créneaux : module commandes. Les paramètres exposent déjà la devise, les
  horaires, les modes de service, les frais de livraison et le délai d'expiration.
- « Mot de passe oublié » par e-mail : il faudrait un service d'envoi d'e-mails. Non demandé,
  à discuter.
