import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";

/**
 * Configuration Firebase (notifications push, FCM). Ces valeurs sont publiques par conception :
 * elles identifient l'application web, elles ne donnent aucun acces aux donnees.
 * Sans configuration, les notifications push sont simplement masquees.
 */
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ?? "";

export const PUSH_CONFIGURED = Boolean(config.apiKey && config.projectId && config.messagingSenderId && config.appId && VAPID_KEY);

export function firebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(config);
}
