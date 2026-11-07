// Diagnostic des notifications push : quels appareils sont enregistres, et que repond Firebase.
//   npm run push:test                         -> liste les appareils enregistres (jamais le jeton entier)
//   npm run push:test -- ines.mejri@restostock.test   -> ENVOIE une vraie notification de test a cette personne
require('@next/env').loadEnvConfig(require('node:path').resolve(__dirname, '..'));
const fs = require('node:fs');
const { MongoClient } = require('mongodb');
const { cert, initializeApp } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');

const CHANNEL = 'restostock-equipe';
const tail = (t) => '…' + String(t).slice(-6);

(async () => {
  const mongo = new MongoClient(process.env.MONGODB_URI);
  await mongo.connect();
  const db = mongo.db();
  const email = (process.argv[2] || '').trim().toLowerCase();
  const users = new Map((await db.collection('users').find({}).project({ email: 1 }).toArray()).map((u) => [String(u._id), u.email]));

  if (!email) {
    const rows = await db.collection('push_tokens').find({}).toArray();
    console.log(`${rows.length} appareil(s) enregistre(s) :`);
    for (const r of rows) console.log(` - ${users.get(String(r.userId)) ?? r.userId} | ${r.platform ?? 'web'} | vu ${new Date(r.lastSeenAt).toLocaleString('fr-FR')} | jeton ${tail(r.token)}`);
    if (!rows.length) console.log(' AUCUN : aucun appareil ne s\'est enregistre (bouton « Activer les notifications » jamais valide).');
    return mongo.close();
  }

  const userId = [...users].find(([, e]) => e === email)?.[0];
  if (!userId) { console.log('X Aucun compte avec cet e-mail :', email); return mongo.close(); }
  const rows = await db.collection('push_tokens').find({ userId }).toArray();
  console.log(`${email} : ${rows.length} appareil(s) enregistre(s).`);
  if (!rows.length) { console.log('X Aucun appareil pour ce compte : c\'est la cause (rien a qui envoyer).'); return mongo.close(); }

  const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
  const app = initializeApp({ credential: cert(JSON.parse(fs.readFileSync(path, 'utf8'))) });
  const messaging = getMessaging(app);
  const data = { title: 'Test RestoStock', body: 'Notification de test envoyee par le serveur.', url: '/personnel' };
  for (const r of rows) {
    const platform = r.platform ?? 'web';
    const message = platform === 'android'
      ? { token: r.token, notification: { title: data.title, body: data.body }, data, android: { priority: 'high', notification: { channelId: CHANNEL } } }
      : { token: r.token, data, webpush: { headers: { Urgency: 'high', TTL: '86400' } } };
    try {
      await messaging.send(message);
      console.log(` OK  ${platform} ${tail(r.token)} : Firebase a accepte et livre le message.`);
    } catch (e) {
      console.log(` ECHEC ${platform} ${tail(r.token)} : ${e.code || 'erreur'} - ${String(e.message).replace(/\s+/g, ' ').slice(0, 200)}`);
    }
  }
  await mongo.close();
})().catch((e) => { console.log('X', e.message); process.exit(1); });
