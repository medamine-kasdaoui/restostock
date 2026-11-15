# Finance intégrée — contrat pour l’équipe

Le backend principal est la source de vérité. Le prototype `../restostock-finance` reste une référence et n’est pas nécessaire pour lancer cette intégration.

## Données et autorisations

- Chaque requête utilise l’organisation de la session, jamais une organisation envoyée par le navigateur.
- Patron (`analytics.view`) : tableaux, écritures, paiements, rapports et analyses.
- Caissier (`payments.record`) : commandes clients et règlements ; pas de dépenses ou de rapports de gestion.
- Fournisseur (`supplier.payments.manage`) : écritures de son organisation uniquement.
- Les écritures et leurs règlements sont enregistrés avec audit dans une transaction MongoDB. Un replica set est nécessaire, comme pour le stock.

## API

Préfixe `/api`, cookies de session existants :

| Méthode | Route | Usage |
|---|---|---|
| GET | `/finance/summary?days=30` | Totaux, soldes et flux ; période 7, 30 ou 90 jours |
| POST | `/finance/entries` | Créer une écriture non réglée |
| POST | `/finance/entries/:id/payments` | Enregistrer un règlement partiel ou total |
| GET | `/finance/export?days=30` | Export CSV des flux de la période |
| GET | `/finance/insights?days=30` | Synthèse déterministe et alertes |
| POST | `/orders/:id/payments` | Règlement des commandes existantes, sans copie comptable |

Création : `{ idempotencyKey: UUIDv4, kind, label, party, category, reference, amount: "48.125" }`.
Types restaurant : EXPENSE, SUPPLIER, CASH_IN, CASH_OUT. Fournisseur : EXPENSE, SUPPLIER_SALE, CASH_IN, CASH_OUT.
Règlement d’écriture : `{ idempotencyKey: UUIDv4, amount: "12.000", method: "CASH" | "TRANSFER" }`.
Une même clé peut être rejouée après une erreur réseau sans recréer l’opération. Conserver cette clé tant que le résultat de l’opération est incertain. Une référence est unique par organisation.
Les montants des nouvelles écritures sont stockés en unités minimales entières (TND : millimes). Le contrat historique des commandes reste en dinars ; l’adaptateur Finance fait la conversion.

## Liens avec les autres modules

Commandes : les paiements positifs et les corrections négatives alimentent les flux directement. Les ventes sont datées de la remise et les flux de leur règlement. Les commandes annulées ne gonflent pas les créances ; les montants déjà encaissés sont signalés pour examen. Le suivi public reçoit uniquement les agrégats `paidAmount` et `remainingAmount`, pas le journal interne.

Stock : les mouvements LOSS sont valorisés avec la quantité et le coût unitaire du lot. Un coût absent est signalé ; il ne devient pas une fausse perte de zéro.

Marketplace : actuellement une page d’attente dans le projet principal. Les factures fournisseurs se saisissent donc manuellement dans Finance. Le futur service Achats devra créer l’écriture dans la même transaction que sa confirmation, avec `sourceType: PURCHASE` et `sourceId` égal à l’identifiant achat. Un index unique est déjà prévu pour empêcher le doublon. Ne pas créer une seconde écriture pour une commande repas.

Recettes/production : pas de marge matière calculée tant que les consommations de recettes ne sont pas reliées. Les achats ne représentent pas automatiquement le coût des plats consommés.

## Limites explicites

Les règlements saisis sont un enregistrement d’espèces ou de virement déjà effectué, pas un transfert bancaire. L’intégration Konnect du prototype n’a pas été transférée vers ces nouvelles commandes ; elle nécessite un raccordement dédié et des identifiants de test. Aucun paiement réel n’est activé.
L’assistant utilise des règles explicites, pas un modèle IA. Le choix d’un service IA reste à définir avec le professeur.
Les soldes sont globaux ; les flux et ventes sont filtrés par période. Le solde de caisse est théorique ; enregistrer un apport initial si nécessaire. La devise différente ou la précision différente sont exclues et signalées. Au-delà de 10 000 documents, le service refuse un total partiel ; prévoir des agrégations paginées avant un déploiement à grande échelle.

## Vérification

`node --test tests/finance-core.test.mjs`

`node tests/finance-integration.cjs` : MongoDB configuré requis ; documents temporaires supprimés après test. Vérifie transactions, paiements concurrents, permissions et isolation.
`npm run typecheck`
`npm run build`

Lancement : backend `npm run dev` (4200), frontend `npm run dev` (3000). Se connecter avec un compte habilité et ouvrir `/finance`.

Validation réalisée : backend compilé, types vérifiés, quatre tests de calcul passés, test d’intégration MongoDB passé. Frontend compilé avec `npm run build -- --webpack` ; le build Turbopack est bloqué dans cet environnement par une restriction de création de port. Les fichiers Finance passent ESLint. Aucune validation visuelle dans un navigateur authentifié n’a été réalisée.
