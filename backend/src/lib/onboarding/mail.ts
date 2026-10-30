import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { OnboardingMail } from '../../models/onboarding';
export type MailPayload = { html: string; text: string };
function key() {
  const value = process.env.MAIL_ENCRYPTION_KEY ?? '';
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new Error('MAIL_ENCRYPTION_KEY doit être configurée (32 octets hexadécimaux).');
  return Buffer.from(value, 'hex');
}
export function encryptPayload(payload: MailPayload) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(b => b.toString('base64')).join('.');
}
export function decryptPayload(value: string): MailPayload {
  const [iv, tag, data] = value.split('.').map(s => Buffer.from(s, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', key(), iv); decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
}
export function appUrl() {
  const url = new URL(process.env.PUBLIC_APP_URL ?? 'http://localhost:3000');
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Origine de l’application invalide.');
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('PUBLIC_APP_URL HTTPS requis en production.');
  return url.origin;
}
export function smtpTransport() {
  return nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 465), secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD?.replace(/\s/g, '') }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000, disableFileAccess: false, disableUrlAccess: true });
}
export async function queueMail(registrationId: string, kind: string, to: string, subject: string, content: MailPayload) {
  return OnboardingMail.findOneAndUpdate({ key: `${registrationId}:${kind}` }, { $setOnInsert: { registrationId, to, subject, payload: encryptPayload(content), status: 'QUEUED' } }, { upsert: true, new: true });
}
export async function deliverMail(id: string) {
  const cutoff = new Date(Date.now() - 120000);
  const row = await OnboardingMail.findOneAndUpdate({ _id: id, $or: [{ status: { $in: ['QUEUED', 'FAILED'] } }, { status: 'SENDING', lockedAt: { $lt: cutoff } }] }, { $set: { status: 'SENDING', lockedAt: new Date() } }, { new: true }).select('+payload');
  if (!row) return;
  try {
    if (process.env.MAIL_MODE === 'demo') {
      await OnboardingMail.updateOne({ _id: id }, { $set: { status: 'DEMO' }, $unset: { lastError: 1 } }); return;
    }
    if (process.env.MAIL_MODE !== 'smtp' || !process.env.SMTP_HOST || !process.env.SMTP_USER) throw new Error('SMTP_NOT_CONFIGURED');
    const payload = decryptPayload(row.payload);
    await sendBrandedMail(row.id, row.to, row.subject, payload);
    await OnboardingMail.updateOne({ _id: id }, { $set: { status: 'SENT', sentAt: new Date() }, $unset: { lastError: 1 } });
  } catch {
    await OnboardingMail.updateOne({ _id: id }, { $set: { status: 'FAILED', lastError: 'Envoi non confirmé. Vérifiez la configuration SMTP puis relancez.' } });
  }
}

export async function sendBrandedMail(id: string, to: string, subject: string, payload: MailPayload) {
  const transport = smtpTransport();
  try {
    const info = await transport.sendMail({ from: process.env.MAIL_FROM ?? process.env.SMTP_FROM, to, subject, html: payload.html, text: payload.text,
      messageId: `<${id}@restostock.mail>`, attachments: [{ filename: 'restostock.png', path: path.join(process.cwd(), 'assets/logo.png'), cid: 'restostock-logo' }] });
    if (!info.accepted?.length) throw new Error('SMTP_REJECTED');
  } finally { transport.close(); }
}
