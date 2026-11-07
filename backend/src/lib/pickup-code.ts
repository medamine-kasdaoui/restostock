import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { loadEnv } from './env';

/**
 * Code de retrait (QR) signe : "rs1.<idCommande>.<signature HMAC-SHA256>".
 * La base ne garde que l'empreinte SHA-256 du code ; il est efface apres la remise,
 * ce qui le rend utilisable une seule fois (CMD-07).
 * Port fidele de backend/src/orders/pickup-code.ts (backend equipe).
 */
const QR_PREFIX = 'rs1';
const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^rs1\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/;

function signature(orderId: string) {
  return createHmac('sha256', loadEnv().pickupQrSecret)
    .update(`restostock:pickup:${QR_PREFIX}:${orderId.toLowerCase()}`)
    .digest('base64url');
}

export function createPickupCode(orderId: string): string {
  if (!ORDER_ID.test(orderId)) throw new Error('Identifiant de commande invalide pour le QR de retrait.');
  return `${QR_PREFIX}.${orderId.toLowerCase()}.${signature(orderId)}`;
}

function pickupSecret() {
  const value = loadEnv().pickupQrSecret;
  if (Buffer.byteLength(value, 'utf8') < 32) throw new Error('PICKUP_QR_SECRET doit contenir au moins 32 octets.');
  return value;
}

export function createManualPickupCode(orderId: string): string {
  if (!ORDER_ID.test(orderId)) throw new Error('Identifiant de commande invalide pour le code de retrait.');
  const digest = createHmac('sha256', pickupSecret()).update(`restostock:pickup:manual:v1:${orderId.toLowerCase()}`).digest();
  return String(digest.readUInt32BE(0) % 1_000_000).padStart(6, '0');
}

export function hashManualPickupCode(orderId: string, code: string): string {
  if (!ORDER_ID.test(orderId) || !/^\d{6}$/.test(code)) throw new Error('Code manuel de retrait invalide.');
  return createHmac('sha256', pickupSecret()).update(`restostock:pickup:manual-hash:v1:${orderId.toLowerCase()}:${code}`).digest('hex');
}

export function hashPickupCode(code: string): string {
  return createHash('sha256').update(code, 'utf8').digest('hex');
}

/** Comparaisons en temps constant : la duree de reponse ne revele pas le bon code. */
export function verifyPickupCode(orderId: string, code: unknown, expectedHash: string | null | undefined): boolean {
  if (typeof code !== 'string' || !expectedHash || !/^[a-f\d]{64}$/i.test(expectedHash)) return false;
  const parts = CODE.exec(code);
  if (!parts || parts[1].toLowerCase() !== orderId.toLowerCase()) return false;

  const supplied = Buffer.from(code, 'utf8');
  const expected = Buffer.from(createPickupCode(orderId), 'utf8');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
  return timingSafeEqual(Buffer.from(hashPickupCode(code), 'hex'), Buffer.from(expectedHash, 'hex'));
}

function hashesMatch(actualHash: string, expectedHash: string | null | undefined): boolean {
  if (!expectedHash || !/^[a-f\d]{64}$/i.test(expectedHash)) return false;
  const actual = Buffer.from(actualHash, 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function verifyManualPickupCode(orderId: string, code: unknown, expectedHash: string | null | undefined): boolean {
  if (!ORDER_ID.test(orderId) || typeof code !== 'string' || !/^\d{6}$/.test(code)) return false;
  return hashesMatch(hashManualPickupCode(orderId, code), expectedHash);
}

export function verifyPickupQrToken(orderId: string, code: unknown, expectedHash: string | null | undefined): boolean {
  return verifyPickupCode(orderId, code, expectedHash);
}
