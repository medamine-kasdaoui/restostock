# Préparer le suivi du module Finance

## Présentation en une minute

« Je développe le module Finance, reporting et aide à la décision de RestoStock. J’ai préparé une première version fonctionnelle sous Next.js, avec les interfaces et une API commune. Elle permet de saisir des paiements et des dépenses, de suivre la caisse, de consulter des indicateurs et d’exporter les opérations. La démonstration utilise des données fictives persistantes. Un connecteur MongoDB est prêt à être configuré. L’authentification et les données des autres modules seront intégrées avec l’équipe. »

## Démonstration en cinq minutes

1. **Vue d’ensemble** — expliquer les quatre indicateurs et montrer le graphique des flux. Préciser qu’un encaissement est différent d’une vente.
2. **Paiements clients** — rechercher Atelier Nord, ouvrir le détail, montrer le montant total et le solde, enregistrer le règlement. Aucun transfert réel n’est effectué.
3. **Caisse et dépenses** — ajouter une dépense « Achat de produits d’entretien » de 25 TND, mode espèces, déjà réglée. Montrer le nouveau solde.
4. **Rapports** — afficher la répartition des dépenses et exporter les opérations en CSV. L’impression permet d’enregistrer un PDF depuis le navigateur.
5. **Assistant décisionnel** — générer la synthèse. Expliquer que le prototype utilise des règles et qu’un modèle IA sera branché sur les indicateurs vérifiés.
6. **Journal** — montrer la trace de création et de règlement, puis recharger la page pour démontrer la persistance.

## Ce qui fonctionne

Navigation entre six interfaces ; recherche ; filtres de période et de statut ; création d’opérations ; enregistrement du solde réglé ; calcul de caisse ; graphiques ; export CSV ; impression ; journal ; validation serveur ; stockage local et code du connecteur MongoDB.

## Ce qui reste à intégrer

- Authentification et autorisations selon le restaurant et le rôle.
- Liens réels aux commandes clients et aux achats fournisseurs.
- Versements datés séparément, paiements partiels saisis, remboursements et clôture de caisse.
- Données réelles de ventes servies, coûts des ingrédients et pertes.
- Prestataire de paiement en environnement de test.
- Service IA avec validation des sorties et protection des données.
- Tests MongoDB avec la base de l’équipe.

## Réponses aux questions probables

**Pourquoi Next.js pour les deux côtés ?** Les pages et les routes API se trouvent dans le même projet, conformément au choix de l’équipe. Les calculs et validations sensibles restent dans le serveur.

**Pourquoi des millimes entiers ?** Pour représenter exactement les montants en TND dans le prototype. La conversion vers les dinars est faite uniquement pour la saisie et l’affichage.

**Comment éviter les doublons ?** Chaque création utilise un identifiant unique et une référence contrôlée. Compléter une opération déjà réglée ne crée pas un deuxième règlement.

**Est-ce que MongoDB est déjà connecté ?** Le connecteur est implémenté. La démonstration utilise un fichier local tant que l’URI MongoDB n’est pas fournie. Ne pas annoncer une connexion testée si elle ne l’a pas été.

**Est-ce une IA réelle ?** Pas encore : la synthèse actuelle est déterministe. Elle permet de présenter l’interface et les données d’entrée du futur service IA sans inventer des résultats.

**Est-ce prêt pour la production ?** Non. C’est un prototype de suivi local. Les contrôles d’accès et l’intégration des données métier sont nécessaires avant toute utilisation réelle.
