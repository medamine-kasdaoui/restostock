# Démarrage local de RestoStock

Depuis ce dossier backend :

```sh
npm run dev:local
```

Cette commande vérifie MongoDB, puis lance le backend (4200) et le frontend voisin (3000). Les journaux vont dans `.local-logs/dev.log` de chaque projet, pour ne pas dépendre d'un ancien terminal d'agent. Les processus continuent après fermeture du terminal.

Si un serveur est déjà disponible, il est réutilisé. Si un port est occupé par un serveur bloqué, la commande s'arrête avec un message ; elle ne supprime pas le processus automatiquement. Arrêter le serveur dans son terminal (Ctrl+C), ou identifier son PID avec `lsof -nP -iTCP:4200 -sTCP:LISTEN` / `lsof -nP -iTCP:3000 -sTCP:LISTEN`, puis `kill PID` après vérification.

Accès : http://localhost:3000
Sonde backend et MongoDB : http://localhost:4200/api/health

## MongoDB Compass sur ce Mac

Le serveur existant écoute sur **27018**, avec le replica set `rs0` :

```text
mongodb://127.0.0.1:27018/restostock?replicaSet=rs0
```

La connexion Compass enregistrée s'appelle **RestoStock local 27018**. L'ancienne connexion localhost:27017 ne correspond pas au serveur actuel.

Depuis le 2 novembre, RestoStock utilise sa propre instance MongoDB sur 27018, dans le dossier privé du backend `.local-mongo/data`. Les 12 collections de la base du port 27017 ont été copiées et vérifiées avant la bascule. Les nouvelles écritures vont sur 27018. Le lanceur `npm run dev:local` redémarre cette instance si nécessaire. Pour utiliser les versions déjà compilées, lancer `npm run dev:local -- --preview`. Le service Homebrew sur 27017 reste indépendant.

## Diagnostic du 26 octobre 2026

MongoDB répondait déjà sur 27018. Compass utilisait 27017. Les journaux Next.js des anciens serveurs montraient `write EPIPE` ; le frontend rapportait aussi `socket hang up` vers le backend. Les dépendances des deux projets indiquaient Next.js 16.4.0. Aucune réinstallation ou suppression de base n'a été nécessaire pour le diagnostic.

## Correctifs et vérifications

Next.js et eslint-config-next ont été mis à jour vers 16.4.1, correctif officiel du 14 octobre 2026. Les deux compilations passent désormais avec Turbopack ; npm indique zéro vulnérabilité après installation. Tests des calculs et des transactions Finance réussis. Un lancement temporaire du backend corrigé a confirmé : santé HTTP 200, Finance sans session HTTP 401 et validation de connexion HTTP 400. L'écran de connexion frontend a été ouvert et vérifié.

La base locale `restostock` ne contient actuellement aucun utilisateur, restaurant ou commande. Les tests n'ont ajouté que des documents temporaires avec des identifiants aléatoires, supprimés après vérification. Aucun compte existant n'a été changé. Une récupération de données ou une création explicite de comptes de démonstration est nécessaire avant de tester une session authentifiée.

Les anciens processus bloqués (PID 35770 et 47871 au moment du diagnostic) doivent être arrêtés depuis le terminal utilisateur avant de relancer `npm run dev:local`. Leur arrêt a été refusé à l'environnement de l'assistant. Ces PID peuvent changer ; revérifier les ports si nécessaire.

## Comptes locaux de démonstration

Créés à la demande de l'utilisateur : `admin@restostock.test`, `patron@restostock.test`, `chef@restostock.test`, `caissier@restostock.test`, `livreur@restostock.test`, `fournisseur@restostock.test`.
Le mot de passe généré est dans `.demo-accounts.json`, fichier privé ignoré par Git. Utiliser le Patron pour toutes les pages Finance. Ces comptes ne contiennent pas de commandes ou de règlements fictifs.

Pour recréer uniquement les éléments de démonstration manquants : `npm run db:seed:demo`. Le script refuse la production et les bases distantes, utilise une transaction, ne vide aucune collection et ne réinitialise pas les mots de passe existants. Les connexions des six rôles et les droits Finance ont été vérifiés ; les sessions de vérification ont été révoquées.
