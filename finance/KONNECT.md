# Paiement Konnect

Le connecteur sandbox est implémenté mais n’a pas été testé contre un compte Konnect : aucun identifiant n’a été fourni. La production est volontairement bloquée dans la configuration car l’API finance et l’espace restaurant de ce prototype ne disposent pas encore d’authentification et d’isolation par organisation.

## Configuration locale

Créer un compte de test sur https://dashboard.sandbox.konnect.network et récupérer la clé API et l’identifiant du portefeuille. Copier les variables de `.env.example` dans `.env.local` (sans écraser les variables MongoDB existantes) puis renseigner :

```
KONNECT_ENV=sandbox
KONNECT_API_KEY=...
KONNECT_WALLET_ID=...
APP_URL=https://adresse-publique-de-test
```

Ne pas partager la clé dans le chat ou Git. Redémarrer le serveur après configuration. APP_URL doit atteindre cette application via HTTPS pour que Konnect puisse joindre `/api/payments/konnect`. Ne pas exposer ce prototype contenant des données réelles : les routes restaurant ne sont pas encore protégées. L’ouverture d’un hébergement public sécurisé reste une étape distincte.

## Parcours

Choisir Konnect dans le panier, confirmer la commande, puis continuer vers la page hébergée par Konnect. Les données de carte ne passent pas par RestoStock. Utiliser uniquement les cartes de test de la documentation : https://docs.konnect.network/docs/en/overview/environments .

La notification GET contient `payment_ref`. Le serveur ne lui fait pas confiance : il relit le paiement dans l’API Konnect puis vérifie référence, orderId, TND, portefeuille bénéficiaire, statut completed et montant reçu exact. Une répétition n’encaisse pas deux fois. Le bouton « vérifier le paiement » utilise ce même contrôle après retour dans Mes commandes. Le webhook retourne une réponse JSON ; revenir manuellement au site si Konnect ouvre cette réponse.

La tentative est enregistrée avant tout appel externe. En cas de timeout ou résultat incertain, elle reste bloquée pour éviter la création aveugle d’un second paiement. Consulter le tableau de bord du prestataire et effectuer un rapprochement avant toute nouvelle tentative. Une session expirée nécessite également un traitement manuel ; le renouvellement automatique n’est pas implémenté.

## Tests et limites

Les tests locaux couvrent le rapprochement idempotent, les erreurs de montant/devise/commande/bénéficiaire et le refus des confirmations manuelles ou simulées sur les commandes Konnect. Ils ne remplacent pas une recette sandbox réelle. Le détail `receiverWallet.id` ou `_id` doit être confirmé sur la réponse de votre compte ; toute réponse différente échoue sans encaissement.

Avant production : sécuriser les comptes et toutes les routes restaurant ; isoler les organisations ; séparer données de test et données réelles ; remplacer le stockage agrégé ; mettre en place journal des tentatives, récupération des initialisations ambiguës, remboursements, limitation de débit et supervision ; valider le compte marchand et exécuter une recette complète. Les paiements réels ne sont pas activables simplement en renseignant une clé production dans cette version.

Documentation officielle :
- https://docs.konnect.network/docs/en/api-integration/endpoints/initiate-payment
- https://docs.konnect.network/docs/en/api-integration/endpoints/get-payment-details
- https://docs.konnect.network/docs/en/api-integration/endpoints/webhook
