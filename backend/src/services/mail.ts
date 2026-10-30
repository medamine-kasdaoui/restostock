import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { OnboardingMailModel } from '../models/registration';

/**
 * E-mails transactionnels (inscription, recuperation de mot de passe).
 * - contenu chiffre en base (AES-256-GCM, cle MAIL_ENCRYPTION_KEY) ;
 * - MAIL_MODE=demo : les messages sont conserves sans envoi ; MAIL_MODE=smtp : envoi reel ;
 * - les liens utilisent PUBLIC_APP_URL (jamais un en-tete HTTP).
 */
export type MailPayload = { html: string; text: string };

function key(): Buffer {
  const value = process.env.MAIL_ENCRYPTION_KEY ?? '';
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new Error('MAIL_ENCRYPTION_KEY doit être configurée (32 octets hexadécimaux).');
  return Buffer.from(value, 'hex');
}

export function encryptPayload(payload: MailPayload): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function decryptPayload(value: string): MailPayload {
  const [iv, tag, data] = value.split('.').map((s) => Buffer.from(s, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
}

export function appUrl(): string {
  const url = new URL(process.env.PUBLIC_APP_URL ?? 'http://localhost:3000');
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error("Origine de l'application invalide.");
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('PUBLIC_APP_URL HTTPS requis en production.');
  }
  return url.origin;
}

export function isSmtpConfigured(): boolean {
  return process.env.MAIL_MODE === 'smtp' && Boolean(process.env.SMTP_HOST) && Boolean(process.env.SMTP_USER);
}

function smtpTransport() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 465),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD?.replace(/\s/g, '') },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    disableUrlAccess: true,
  });
}

export async function sendBrandedMail(id: string, to: string, subject: string, payload: MailPayload): Promise<void> {
  const transport = smtpTransport();
  try {
    const info = await transport.sendMail({
      from: process.env.MAIL_FROM ?? process.env.SMTP_FROM,
      to,
      subject,
      html: payload.html,
      text: payload.text,
      messageId: `<${id}@restostock.mail>`,
      attachments: [{ filename: 'restostock.png', path: path.join(process.cwd(), 'assets/logo.png'), cid: 'restostock-logo' }],
    });
    if (!info.accepted?.length) throw new Error('SMTP_REJECTED');
  } finally {
    transport.close();
  }
}

/** Met un message en file (idempotent par registrationId + kind). */
export async function queueMail(registrationId: string, kind: string, to: string, subject: string, content: MailPayload) {
  return OnboardingMailModel.findOneAndUpdate(
    { key: `${registrationId}:${kind}` },
    { $setOnInsert: { registrationId, to, subject, payload: encryptPayload(content), status: 'QUEUED' } },
    { upsert: true, new: true },
  );
}

/** Envoie (ou conserve en mode demo) un message en file ; reprend un envoi interrompu apres 2 minutes. */
export async function deliverMail(id: string): Promise<void> {
  const cutoff = new Date(Date.now() - 120_000);
  const row = await OnboardingMailModel.findOneAndUpdate(
    { _id: id, $or: [{ status: { $in: ['QUEUED', 'FAILED'] } }, { status: 'SENDING', lockedAt: { $lt: cutoff } }] },
    { $set: { status: 'SENDING', lockedAt: new Date() } },
    { new: true },
  ).select('+payload');
  if (!row) return;
  try {
    if (process.env.MAIL_MODE === 'demo') {
      await OnboardingMailModel.updateOne({ _id: id }, { $set: { status: 'DEMO' }, $unset: { lastError: 1 } });
      return;
    }
    if (!isSmtpConfigured()) throw new Error('SMTP_NOT_CONFIGURED');
    await sendBrandedMail(row._id, row.to, row.subject, decryptPayload(row.payload));
    await OnboardingMailModel.updateOne({ _id: id }, { $set: { status: 'SENT', sentAt: new Date() }, $unset: { lastError: 1 } });
  } catch {
    await OnboardingMailModel.updateOne(
      { _id: id },
      { $set: { status: 'FAILED', lastError: 'Envoi non confirmé. Vérifiez la configuration SMTP puis relancez.' } },
    );
  }
}
