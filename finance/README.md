# RestoStock Finance

Prototype local du module 6 : Finance, reporting et aide à la décision. Next.js (frontend et API), React, TypeScript et connecteur MongoDB. Interface en français, devise TND.

## Démarrer

Prérequis : Node.js 20.9 ou supérieur et npm.

```sh
npm install
npm run dev
```

Ouvrir http://localhost:3000. Si ce port est occupé, utiliser l’adresse affichée dans le terminal.

```sh
npm test
npm run build
npm start
```

## Stockage

Sans configuration, les opérations sont enregistrées dans `.data/finance.json` au premier changement. Le jeu initial comprend 15 opérations fictives. Ce mode convient à une démonstration locale avec un seul serveur, pas à un hébergement distribué.

Pour MongoDB, copier `.env.example` vers `.env.local`, renseigner `MONGODB_URI` et redémarrer. Une base de démonstration est initialisée séparément ; les données du fichier ne sont pas migrées automatiquement. La collection `finance_demo` contient un document d’état avec contrôle de version pour éviter les écrasements concurrents. C’est une structure de prototype, à séparer en collections métier pour l’intégration.

## Interfaces disponibles

- Vue d’ensemble : encaissements, décaissements, caisse, créances et graphique hebdomadaire.
- Paiements clients et fournisseurs : recherche, filtres, création, détail et enregistrement du solde réglé.
- Caisse et dépenses : dépenses par catégorie et journal des opérations en espèces.
- Rapports : tableau filtrable, répartition des dépenses, CSV et impression PDF via le navigateur.
- Assistant décisionnel : synthèse par règles et identification des paiements partiels, sans modèle IA connecté.
- Journal des opérations : créations et règlements.

Les montants sont stockés en millimes entiers. Les règlements répétés sont idempotents. Les saisies sont validées côté serveur. Un identifiant et une référence empêchent les doublons de création. Le CSV neutralise les cellules susceptibles d’être interprétées comme formules.

## Parcours pour le suivi

1. Présenter le tableau de bord et préciser que les données sont fictives.
2. Ouvrir les paiements clients, filtrer « Partiel », ouvrir la commande traiteur et enregistrer le solde.
3. Ajouter une dépense de 25 TND en espèces, déjà réglée.
4. Revenir au tableau de bord : montrer le changement de caisse.
5. Consulter le journal des opérations et les rapports ; exporter en CSV.
6. Générer la synthèse et présenter les données utilisées et les limites.
7. Recharger : les changements sont conservés.

## Limites explicites et suite de l’intégration

Ce prototype est destiné à tourner sur localhost. Il ne dispose pas d’authentification ou d’isolation multi-organisation : ne pas le publier ni utiliser de données réelles avant ajout de ces contrôles. Le rôle affiché est fictif. Aucun prestataire de paiement, compte bancaire ni modèle IA n’est connecté. « Carte (test) » est une simple catégorie de saisie et ne constitue pas une intégration de paiement en sandbox.

Les règlements sont agrégés par opération et datés de l’opération initiale. Les versements successifs, dates d’encaissement distinctes, remboursements, clôtures de caisse et rapprochements ne sont pas encore modélisés. Les recettes de trésorerie ne représentent pas les ventes servies. La rentabilité matière et les pertes sont des indicateurs fixes du jeu initial, explicitement signalés ; ils devront provenir des modules commandes et stock.

Pour l’intégration équipe : définir les liens `restaurantId`, `orderId`, `purchaseId`, `userId`, créer les collections paiements/versements/dépenses/sessions de caisse/audit, contrôler les droits au serveur et utiliser des transactions pour les écritures liées. Les ventes et pertes doivent être lues depuis leurs modules sources sans double saisie. L’IA recevra uniquement les agrégats vérifiés. Les clés restent au serveur.

## API de démonstration

`GET /api/finance` : état et type de stockage.

`POST /api/finance` avec `action: "add"` et `entry` : créer une opération.

`POST /api/finance` avec `action: "settle"` et `id` : compléter un règlement.

Aucune route de suppression n’est exposée. Pour repartir à zéro en mode fichier, arrêter le serveur puis supprimer uniquement `.data/finance.json`. En MongoDB, utiliser une nouvelle base de démonstration.
