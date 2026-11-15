# RestoStock sur Android

Application Capacitor : `tn.restostock.app`, nom affiché **RestoStock**.

## État vérifié le 7 novembre 2026

- Projet Android généré dans `android/` et icône RestoStock ajoutée.
- Application Android enregistrée dans Firebase `restostock-74dbb`.
- Configuration `android/app/google-services.json` récupérée et ignorée par Git.
- APK compilée avec Java 21 et le SDK Android déjà présents sur ce Mac.
- 5 tests frontend et 29 tests backend réussis ; TypeScript et ESLint sur les fichiers modifiés réussis.
- Identifiants Firebase du backend acceptés par Google lors d'un envoi de validation sans destinataire réel.
- Installation et réception réelle des notifications à terminer : le Samsung a été débranché avant l'installation.

## Relancer la démonstration sur ce Mac

Le backend écoute sur **4200** et le frontend sur **3000**. S'ils tournent déjà, les conserver.
Sinon, depuis `../backend`, utiliser `npm run dev:local`.

Depuis ce dossier frontend, avec le Samsung branché et le débogage USB autorisé :

```sh
~/Library/Android/sdk/platform-tools/adb devices -l
~/Library/Android/sdk/platform-tools/adb -s R58NA0WA7NY reverse tcp:3000 tcp:3000
~/Library/Android/sdk/platform-tools/adb -s R58NA0WA7NY install -r android/app/build/outputs/apk/debug/app-debug.apk
~/Library/Android/sdk/platform-tools/adb -s R58NA0WA7NY shell am start -n tn.restostock.app/.MainActivity
```

Rétablir `adb reverse` après un débranchement. L'APK charge actuellement le site depuis le Mac : les deux serveurs et le câble sont nécessaires. Pour une application accessible sans le Mac, déployer le site et le backend puis utiliser leur adresse HTTPS.

## Recompiler

```sh
npx cap sync android
cd android
JAVA_HOME='/Applications/Android Studio.app/Contents/jbr/Contents/Home' ANDROID_HOME='/Users/mac/Library/Android/sdk' ./gradlew assembleDebug
```

Si `CAP_SERVER_URL` change, exécuter `cap sync`, recompiler et réinstaller. Le site Next.js reste servi par son serveur ; aucun export statique n'est requis pour cette coque.

## Test des notifications restant à faire

1. Ouvrir **RestoStock** depuis son icône et se connecter avec son compte de démonstration.
2. Dans **Gestion de l'équipe**, toucher **Activer les notifications**, puis autoriser Android.
3. Envoyer une demande de congé de démonstration et revenir à l'accueil Android.
4. Valider cette demande depuis le compte patron sur le Mac.
5. Vérifier la notification, puis la toucher : l'application doit ouvrir `/personnel`.
6. Vérifier aussi une réception pendant que l'application est ouverte sur une autre page.

L'affichage en arrière-plan utilise le payload Firebase `notification + data` et le canal `restostock-equipe`. Un arrêt forcé dans les paramètres Android empêche la réception jusqu'à la prochaine ouverture de l'application.
