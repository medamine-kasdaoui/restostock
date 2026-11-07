/**
 * Lecture et verification des variables d'environnement (backend-next/.env).
 * Le serveur refuse de demarrer si une valeur obligatoire manque : mieux vaut
 * une erreur claire au demarrage qu'un comportement bizarre plus tard.
 * (Port exact de backend/src/config/env.ts — meme contrat.)
 */
import path from 'node:path';

export interface AppEnv {
  nodeEnv: string;
  port: number;
  frontendOrigin: string;
  /**
   * URI MongoDB (ex. mongodb://127.0.0.1:27017/restostock?replicaSet=rs0).
   * Le replica set est OBLIGATOIRE : les transactions multi-documents
   * (lot + mouvement atomiques) ne fonctionnent pas sur un serveur isole.
   */
  mongo: { uri: string };
  session: { cookieName: string; ttlHours: number; cookieSecure: boolean };
  /** Paiement en ligne : Paymee, Konnect (sandbox) ou mock (local, sans reseau). */
  payment: {
    provider: 'mock' | 'konnect' | 'paymee';
    /** Secret HMAC des webhooks signes (jamais dans le depot). */
    webhookSecret: string;
    /** Duree de vie du lien de paiement (minutes). */
    lifespanMinutes: number;
    konnect: {
      apiKey: string | null;
      receiverWalletId: string | null;
      baseUrl: string;
      /** URL DE NOTRE webhook consignee dans Konnect (GET ?payment_ref=...). */
      webhookUrl: string | null;
    };
    paymee: {
      /** Cle API Paymee : utilisee pour l'appel serveur et la signature MD5 du webhook. */
      apiKey: string | null;
      /** https://sandbox.paymee.tn/api/v2 ou https://app.paymee.tn/api/v2 */
      baseUrl: string;
      /** URL HTTPS publique du webhook Paymee ; jamais une URL localhost en production. */
      webhookUrl: string | null;
    };
  };
  login: { maxFailuresPerEmail: number; maxFailuresPerIp: number; windowMinutes: number };
  rateLimit: { perMinute: number; loginPerMinute: number };
  /** Dossier des televersements (scans). */
  uploadsDir: string;
  /** Service OCR interne ; serviceUrl null = OCR coupe, saisie manuelle. */
  ocr: { serviceUrl: string | null; serviceKey: string | null; timeoutMs: number };
  /** Secret HMAC pour les codes de retrait (QR) du module Commandes. */
  pickupQrSecret: string;
  /** Delai par defaut estime de preparation d'une commande (minutes). */
  orderDefaultPreparationMinutes: number;
  /** Limite de debit des routes publiques sans compte (menu, commande, suivi). */
  publicPerMinute: number;
  /** Limite des inscriptions publiques de fournisseur (B2B-01), par IP et par heure. */
  registrationsPerHour: number;
  /** NVIDIA NIM est optionnel : l'assistant reste disponible en mode déterministe sans ces valeurs. */
  nvidia: { apiKey: string | null; baseUrl: string; model: string; timeoutMs: number };
  /** RestoStock Trace : noeud Ethereum (Ganache en local) et fichier ecrit par `truffle migrate`. */
  trace: { rpcUrl: string; deploymentFile: string };
}

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Variable d'environnement manquante : ${name} (voir backend-next/.env)`);
  }
  return value;
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${name} doit etre un entier positif`);
  return n;
}

/** Provider de paiement : mock (local), Konnect ou Paymee. */
function paymentProvider(): 'mock' | 'konnect' | 'paymee' {
  const raw = (process.env.PAYMENT_PROVIDER || 'mock').toLowerCase();
  if (raw !== 'mock' && raw !== 'konnect' && raw !== 'paymee') throw new Error("PAYMENT_PROVIDER doit valoir 'mock', 'konnect' ou 'paymee'");
  return raw;
}

/**
 * Premiere origine du frontend : FRONTEND_ORIGIN peut lister plusieurs origines
 * (ex. localhost + machine LAN) separees par virgules — c'est la premiere qui
 * sert a BUILDER les URLs (paiement, redirections).
 */
export function primaryFrontendOrigin(): string {
  return (loadEnv().frontendOrigin.split(',')[0] ?? '').trim();
}

export function loadEnv(): AppEnv {
  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: int('PORT', 4200),
    frontendOrigin: required('FRONTEND_ORIGIN'),
    mongo: { uri: required('MONGODB_URI') },
    session: {
      cookieName: process.env.SESSION_COOKIE_NAME || 'rs_session',
      ttlHours: int('SESSION_TTL_HOURS', 12),
      cookieSecure: process.env.COOKIE_SECURE === 'true',
    },
    payment: {
      provider: paymentProvider(),
      webhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || 'dev-payment-webhook-secret-change-me',
      lifespanMinutes: int('PAYMENT_LIFESPAN_MINUTES', 30),
      konnect: {
        apiKey: process.env.KONNECT_API_KEY || null,
        receiverWalletId: process.env.KONNECT_RECEIVER_WALLET_ID || null,
        baseUrl: (process.env.KONNECT_BASE_URL || 'https://api.sandbox.konnect.network/api/v2').replace(/\/$/, ''),
        webhookUrl: process.env.KONNECT_WEBHOOK_URL || null,
      },
      paymee: {
        apiKey: process.env.PAYMEE_API_KEY || null,
        baseUrl: (process.env.PAYMEE_BASE_URL || 'https://sandbox.paymee.tn/api/v2').replace(/\/$/, ''),
        webhookUrl: process.env.PAYMEE_WEBHOOK_URL || null,
      },
    },
    login: {
      maxFailuresPerEmail: int('LOGIN_MAX_FAILURES_PER_EMAIL', 5),
      maxFailuresPerIp: int('LOGIN_MAX_FAILURES_PER_IP', 30),
      windowMinutes: int('LOGIN_WINDOW_MINUTES', 15),
    },
    rateLimit: {
      perMinute: int('RATE_LIMIT_PER_MINUTE', 100),
      loginPerMinute: int('LOGIN_RATE_LIMIT_PER_MINUTE', 10),
    },
    uploadsDir: process.env.UPLOAD_DIR || path.resolve(process.cwd(), '..', 'frontend', 'uploads'),
    ocr: {
      serviceUrl: process.env.OCR_SERVICE_URL || null,
      serviceKey: process.env.OCR_SERVICE_KEY || null,
      timeoutMs: int('OCR_TIMEOUT_MS', 30000),
    },
    // Secret HMAC du QR de retrait : en dev, une valeur stable ; en prod, exiger la variable.
    pickupQrSecret: process.env.PICKUP_QR_SECRET || 'dev-pickup-qr-secret-change-me',
    orderDefaultPreparationMinutes: int('ORDER_DEFAULT_PREPARATION_MINUTES', 12),
    publicPerMinute: int('PUBLIC_RATE_LIMIT_PER_MINUTE', 30),
    registrationsPerHour: int('REGISTRATION_RATE_LIMIT_PER_HOUR', 5),
    nvidia: {
      apiKey: process.env.NVIDIA_NIM_API_KEY || null,
      baseUrl: process.env.NVIDIA_NIM_BASE_URL || 'https://integrate.api.nvidia.com/v1',
      model: process.env.NVIDIA_NIM_MODEL || 'nvidia/nemotron-3.5-bolt-e4b',
      timeoutMs: int('NVIDIA_NIM_TIMEOUT_MS', 20000),
    },
    trace: {
      rpcUrl: process.env.TRACE_RPC_URL || 'http://127.0.0.1:8545',
      deploymentFile: process.env.TRACE_DEPLOYMENT_FILE || path.resolve(process.cwd(), 'trace-deployment.json'),
    },
  };
}
