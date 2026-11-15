# Espaces client et restaurant

## Accès

- `/` : finance du restaurant, lien vers l’espace client.
- `/client` : carte, panier, commande, interface de paiement et historique du navigateur.

Les interfaces relisent les données toutes les cinq secondes. Les deux utilisent le même stockage. Une commande crée une écriture financière de même identifiant ; son paiement met à jour cette écriture sans nouvelle saisie côté restaurant.

## Contrats avec les modules de l’équipe

`GET /api/catalogue` renvoie `{restaurantId, name, products, currency, demo}`. Chaque produit possède `id`, `name`, `description`, `price` (millimes), `category`, `emoji`. Remplacer le catalogue fictif dans `src/lib/commerce.ts` par le service menu de l’équipe ; les prix doivent toujours être relus côté serveur.

`POST /api/orders` reçoit `{requestId, customerName, items: [{productId, quantity}], service: "pickup" | "onsite", paymentMethod: "cash" | "demo_card"}`. `requestId` est un UUID de tentative conservé pour les répétitions. Le serveur calcule le total, crée une commande avec prix figés et une écriture finance de même `id`. Le montant du navigateur n’est jamais accepté. L’ordre conserve `restaurantId`, `customerId` et `createdAt` pour préparer les liens d’intégration.

`GET /api/orders` renvoie uniquement les commandes associées au cookie HTTP-only de ce navigateur. Ce cookie est un accès invité de démonstration, pas un compte authentifié.

`POST /api/orders/{id}/payment` reçoit `{result: "success" | "failed"}`. Cette route est UNIQUEMENT UN SIMULATEUR. Elle contrôle le propriétaire et refuse les commandes en espèces. Une réussite règle une seule fois l’écriture associée. Un refus ne crée pas d’encaissement. Une répétition ou un refus tardif ne remet pas un paiement confirmé en échec.

Pour les espèces, ouvrir la ligne WEB correspondante dans les paiements clients du restaurant et confirmer son règlement. Le client voit ensuite le statut réglé. Le paiement par carte simulée augmente les encaissements sans augmenter la caisse espèces.

## Passage à une intégration réelle

Le module commandes devra valider la disponibilité, réserver le stock et gérer la préparation. Ces opérations ne sont pas implémentées par le catalogue de démonstration. L’interface le précise et n’annonce pas de statut de préparation.

Le module utilisateurs devra remplacer l’accès invité et protéger l’espace restaurant ET `/api/finance` par rôle et organisation. L’API finance reste ouverte dans cette démonstration locale, comme avant : ne pas publier ni stocker de vraies données clients. `restaurantId` est actuellement fixe.

Le module paiement devra remplacer le simulateur par une création de session auprès du prestataire, puis un webhook authentifié contrôlant montant, devise, commande et identifiant d’événement. Le navigateur ne doit jamais pouvoir déclarer seul un paiement réel réussi. Ne pas saisir de coordonnées bancaires : aucune n’est demandée ni stockée ici.

Le stockage conserve pour l’instant un état agrégé, en fichier ou document MongoDB. Les identifiants et fonctions métier facilitent la migration vers des collections séparées avec transactions. L’historique détaillé des versements et leur date réelle restent à modéliser, comme indiqué dans le README.

## Démonstration de bout en bout

1. Ouvrir `/client`, ajouter deux bowls, confirmer en paiement en ligne simulé.
2. Tester le refus : aucune augmentation des encaissements.
3. Tester la réussite : la ligne WEB devient réglée côté restaurant, sans augmentation de caisse espèces.
4. Passer une autre commande en espèces : elle apparaît à régler.
5. La régler dans l’espace restaurant, puis regarder son statut se mettre à jour dans « Mes commandes ».

Les tests automatisés couvrent le total serveur, la création idempotente, les paiements répétés, le refus, l’accès d’un autre client et la confirmation des espèces.
