// Verifie la configuration des notifications push (Firebase) SANS rien envoyer a personne.
//   npm run push:check
// Envoie un message « a blanc » (dry run) vers un faux jeton : Google verifie la cle et le projet.
require('@next/env').loadEnvConfig(require('node:path').resolve(__dirname, '..'));
const fs = require('node:fs');
const { cert, initializeApp } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');

(async () => {
  const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
  if (!path) return console.log('X FIREBASE_SERVICE_ACCOUNT_PATH est vide dans .env');
  if (!fs.existsSync(path)) return console.log(`X Fichier introuvable : ${path}`);
  const account = JSON.parse(fs.readFileSync(path, 'utf8'));
  console.log(`Projet Firebase : ${account.project_id}`);
  const app = initializeApp({ credential: cert(account) });
  try {
    await getMessaging(app).send({ token: 'x'.repeat(152), data: { title: 't', body: 'b', url: '/' } }, true);
    console.log('OK : Google a accepte le message a blanc.');
  } catch (e) {
    const code = e.code || '';
    if (code === 'messaging/invalid-argument' || code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
      console.log('OK : la cle et le projet sont acceptes par Google (le faux jeton est refuse, c\'est normal).');
    } else if (code === 'app/invalid-credential') {
      console.log('X Cle refusee ou pas d\'acces a Internet :', String(e.message).replace(/\s+/g, ' ').slice(0, 300));
    } else if (/has not been used|disabled|PERMISSION_DENIED/i.test(e.message)) {
      console.log('X L\'API « Firebase Cloud Messaging API » doit etre activee dans la console Google Cloud du projet.');
      console.log('  ', String(e.message).replace(/\s+/g, ' ').slice(0, 300));
    } else {
      console.log('X Erreur :', code, String(e.message).replace(/\s+/g, ' ').slice(0, 300));
    }
  }
})();
