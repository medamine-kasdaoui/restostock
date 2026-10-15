# Guide de démarrage de l'équipe RestoStock AI

Bienvenue ! Ce guide contient tout ce qu'il faut pour commencer à travailler sur votre module.
Il est identique dans les deux dépôts (`restostock-backend` et `restostock-frontend`).

Ordre de lecture conseillé :
1. ce guide (installation, comptes, règles de travail) ;
2. [INTEGRATION.md](INTEGRATION.md) (protéger vos pages et vos API, ajouter vos collections) ;
3. [README.md](README.md) si vous voulez comprendre en détail le module 1.

---

## 1. Qui fait quoi

| Membre | Module | Votre page (frontend) | Votre dossier (backend) |
|---|---|---|---|
| 1 | Authentification et administration (**terminé**) | `/connexion`, `/accueil`, `/admin/…` | `auth/`, `users/`, `organizations/`, `audit/`, `settings/`, `dashboard/` |
| 2 | Inventaire et gestion des ingrédients | `src/app/(app)/stock/page.tsx` | `src/stock/` (à créer) |
| 3 | Production et recettes | `src/app/(app)/production/page.tsx` | `src/production/` (à créer) |
| 4 | Commandes et expérience client | `src/app/(app)/commandes/page.tsx` | `src/orders/` (à créer) |
| 5 | Marketplace et achats | `src/app/(app)/marketplace/page.tsx` | `src/marketplace/` (à créer) |
| 6 | Finance, reporting et IA décisionnelle | `src/app/(app)/finance/page.tsx` | `src/finance/` (à créer) |

Votre page existe déjà : elle est vide (titre seulement), protégée, et présente dans le menu et
sur la page d'accueil. Vous remplacez son contenu.

## 2. Ce qu'il faut installer (une seule fois)

| Outil | Version | Vérifier |
|---|---|---|
| Node.js | 20.9 ou plus récent | `node -v` |
| Git | toute version récente | `git --version` |
| MongoDB Community Server | 7 ou plus récent | `mongosh --eval "db.version()"` |
| Éditeur | VS Code conseillé | |
| MongoDB Compass (facultatif) | | interface pour voir les données |

**Installer MongoDB :**
- **Mac** :

  ```bash
  brew tap mongodb/brew
  brew install mongodb-community@7.0
  brew services start mongodb-community@7.0
  ```

- **Windows** : télécharger « MongoDB Community Server » sur le site de MongoDB, puis cocher
  « Install MongoDB as a Service » pendant l'installation. MongoDB démarrera alors tout seul
  avec l'ordinateur.

**Accès aux dépôts :** les deux dépôts sont **privés**. Acceptez les **deux** invitations
GitHub, reçues par e-mail ou visibles sur https://github.com/notifications. Sans cela, le
clonage échoue.

## 3. Installation du projet (une seule fois)

```bash
mkdir restostock
cd restostock
git clone https://github.com/youssef1888/restostock-backend.git backend
git clone https://github.com/youssef1888/restostock-frontend.git frontend
```

**Backend :**

```bash
cd backend
npm install
cp .env.example .env
```

Ouvrez `backend/.env` et mettez une valeur à `SEED_PASSWORD`. C'est le mot de passe de **tous**
les comptes de démonstration : au moins 10 caractères, avec des lettres et des chiffres,
par exemple `Demo2026resto`. Chacun choisit le sien : il ne sert que sur votre ordinateur.

```bash
npm run db:seed
```

**Frontend :**

```bash
cd ../frontend
npm install
cp .env.example .env.local
```

> Sous Windows (invite de commandes), remplacez `cp` par `copy`.

## 4. Lancer l'application (à chaque séance)

Ouvrez deux terminaux.

**Terminal 1, l'API** (doit afficher « API RestoStock prête sur http://localhost:4000/api ») :

```bash
cd backend
npm run start:dev
```

**Terminal 2, l'interface :**

```bash
cd frontend
npm run dev
```

Ouvrez ensuite **http://localhost:3000** dans votre navigateur.

## 5. Comptes de démonstration

Le mot de passe de tous ces comptes est la valeur `SEED_PASSWORD` que **vous** avez mise dans
`backend/.env`. Ce sont des données fictives, propres à votre ordinateur.

| E-mail | Rôle | Organisation | Ce qu'il voit |
|---|---|---|---|
| `admin@restostock.test` | Administrateur technique | (plateforme) | organisations, validation des fournisseurs, historique. **Aucun** module métier |
| `patron@restostock.test` | Patron | Le Jasmin | **tout** ce qui concerne son restaurant : les 5 modules, son équipe, les paramètres |
| `chef@restostock.test` | Chef | Le Jasmin | Inventaire, Production, Commandes, Marketplace |
| `caissier@restostock.test` | Caissier | Le Jasmin | Commandes, Finance |
| `livreur@restostock.test` | Livreur | Le Jasmin | Commandes |
| `fournisseur@restostock.test` | Fournisseur | Fromagerie du Cap Bon (active) | Marketplace, Finance |
| `boucher@restostock.test` | Fournisseur | Boucherie El Amen (**en attente**) | connexion refusée tant que l'admin ne l'a pas validée |

**Quels comptes utiliser pour tester votre module ?**

| Membre | Comptes utiles |
|---|---|
| 2 – Inventaire | `patron` (accès complet), `chef` (consultation, pertes), `caissier` (doit être **refusé**) |
| 3 – Production | `patron`, `chef`, `caissier` (doit être **refusé**) |
| 4 – Commandes | `caissier` (prise de commande), `chef` (cuisine), `livreur` (livraisons), `patron` |
| 5 – Marketplace | `fournisseur` (publie ses produits), `patron` et `chef` (achètent). Pour tester une nouvelle inscription : lien « Créer un compte fournisseur » sur la page de connexion, puis validation avec `admin` |
| 6 – Finance | `patron` (indicateurs), `caissier` (caisse), `fournisseur` (ses paiements) |

**Tester avec un autre restaurant (isolation) :** connectez-vous avec `admin`, puis
*Organisations → Nouvelle organisation → Restaurant*. Vérifiez que le patron du restaurant A
ne voit **jamais** les données du restaurant B.

## 6. Règles de travail en équipe (Git)

1. **Ne travaillez jamais directement sur `main`.** Créez votre branche :

   ```bash
   git checkout -b module-stock
   ```

   Noms de branche : `module-stock`, `module-production`, `module-commandes`,
   `module-marketplace`, `module-finance`.
2. **Commits** en français, avec un préfixe : `feat(backend): ...`, `feat(frontend): ...`,
   `fix: ...`, `docs: ...`.
3. **Envoyer votre travail** :

   ```bash
   git push -u origin module-stock
   ```

   Ouvrez ensuite une **Pull Request** sur GitHub. Le membre 1 la relit avant de la fusionner
   dans `main`.
4. **Récupérer le travail des autres** régulièrement :

   ```bash
   git checkout main
   git pull
   git checkout module-stock
   git merge main
   ```

5. **Ne committez jamais** `.env`, `.env.local`, `node_modules/`, `dist/` ou `.next/`. Le
   `.gitignore` les exclut déjà : ne le modifiez pas.
6. **Fichiers du module 1** (`common/`, `auth/`, `users/`, `organizations/`, `audit/`,
   `settings/`, `components/ui/`, `lib/permissions.ts`…) : prévenez avant de les modifier,
   car tout le monde en dépend.

## 7. Les 4 règles de sécurité à respecter

Elles sont détaillées dans INTEGRATION.md.

1. **Filtrez toujours par organisation** : `find({ organizationId: ctx.organizationId, ... })`.
   L'organisation vient de la session (`@CurrentAuth()`), **jamais** d'un champ envoyé par le
   navigateur.
2. **Protégez chaque route** avec `@RequirePermission(Permission.XXX)`. Masquer un bouton ne
   suffit pas.
3. **Enregistrez les actions importantes** dans l'historique avec `AuditService.record(...)` :
   changement de prix, correction de stock, annulation, paiement…
4. **Validez les données reçues** avec un DTO `class-validator`. Les champs inconnus sont
   refusés automatiquement.

## 8. Problèmes fréquents

| Problème | Solution |
|---|---|
| Erreur `ECONNREFUSED 127.0.0.1:27017` (ou « MongooseServerSelectionError ») au lancement de l'API | MongoDB n'est pas démarré. Mac : `brew services start mongodb-community@7.0` ; Windows : démarrer le service « MongoDB » |
| « Variable d'environnement manquante » | Le fichier `backend/.env` n'existe pas : `cp .env.example .env` |
| « SEED_PASSWORD absent ou trop faible » | Mettez une valeur valide dans `backend/.env` (10 caractères, lettres et chiffres) |
| Le mot de passe de démo ne marche plus après avoir changé `SEED_PASSWORD` | Le seed ne modifie pas les comptes existants. Videz la base avec `mongosh restostock --eval "db.dropDatabase()"`, puis relancez `npm run db:seed` |
| « Trop de tentatives » ou erreur 429 à la connexion | Protection anti-attaque : attendez 1 minute (ou 15 minutes après 5 mauvais mots de passe) |
| Page « Impossible d'afficher cette page » | L'API (terminal 1) est arrêtée ou a planté : regardez ce terminal |
| « Port 3000 (ou 4000) already in use » | Un ancien serveur tourne encore : fermez l'autre terminal |
| Page blanche ou ancienne version après une mise à jour | Arrêtez `npm run dev`, supprimez le dossier `frontend/.next`, puis relancez |
| `git clone` demande un mot de passe ou échoue | Acceptez d'abord l'invitation GitHub au dépôt |

## 9. Vérifier avant chaque Pull Request

```bash
cd backend
npm test
npm run test:e2e
npm run lint
```

```bash
cd frontend
npm run lint
npm run typecheck
```

Si quelque chose ne marche pas, contactez le membre 1 (authentification et administration).
