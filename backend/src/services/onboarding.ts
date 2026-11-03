import { createHash, randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { AuthContext } from '../lib/auth-context';
import { AuditAction } from '../lib/audit-actions';
import { AppError } from '../lib/errors';
import { clientIp } from '../lib/request-info';
import { defaultRestaurantSettings } from '../lib/settings.defaults';
import type { CreateRegistrationDto } from '../dto/registration.dto';
import { MembershipModel, MembershipStatus } from '../models/membership';
import { NotificationType } from '../models/notification';
import { OrganizationModel, OrganizationStatus, slugify } from '../models/organization';
import { OnboardingMailModel, RegistrationModel, RegistrationStatus } from '../models/registration';
import { RestaurantSettingsModel } from '../models/restaurant-settings';
import { UserModel } from '../models/user';
import { recordAudit } from './audit';
import { decryptPayload, deliverMail, encryptPayload, queueMail } from './mail';
import { credentialsMail, paymentMail, rejectedMail } from './mail-templates';
import { hashPassword } from './password';
import { notifyPlatformAdmins } from './notifications';
import { isDuplicateKey } from './transaction';

/**
 * Inscription d'un responsable : demande -> decision du super administrateur -> paiement
 * de demonstration -> creation des acces + mot de passe provisoire par e-mail.
 * Le provisionnement est idempotent (identifiants prepares a l'avance, upserts, verrou de 2 minutes) :
 * un paiement repete ou interrompu ne cree jamais de doublon (voir ONBOARDING.md).
 */
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const EMAIL_TAKEN = () => new AppError(409, 'EMAIL_TAKEN', 'Une demande ou un compte existe déjà avec cette adresse.');
const LOCK_MS = 120_000;
const PAYMENT_TTL_MS = 72 * 3600_000;

function view(r: Record<string, any>) {
  return {
    id: String(r._id), email: r.email, firstName: r.firstName, lastName: r.lastName, type: r.type,
    organizationName: r.organizationName, phone: r.phone, address: r.address, activity: r.activity,
    status: r.status, reason: r.reason, createdAt: r.createdAt, decidedAt: r.decidedAt,
    paidAt: r.paidAt, paymentExpiresAt: r.paymentExpiresAt,
  };
}

// ---------------------------------------------------------------- public

export async function createRegistration(dto: CreateRegistrationDto): Promise<{ message: string }> {
  const fields: Record<string, string> = {};
  if (dto.type === 'SUPPLIER' && !dto.activity) fields.activity = 'Indiquez votre activité (120 caractères maximum).';
  if (Object.keys(fields).length) throw new AppError(400, 'VALIDATION_ERROR', 'Vérifiez les informations saisies.', fields);
  if (await UserModel.exists({ email: dto.email })) throw EMAIL_TAKEN();
  try {
    await RegistrationModel.create({ ...dto, activity: dto.activity ?? null });
  } catch (e) {
    if (isDuplicateKey(e)) throw EMAIL_TAKEN();
    throw e;
  }
  // Module Notifications : les administrateurs plateforme voient la demande
  // dans /admin/inscriptions (best effort, sans peser sur la reponse publique).
  await notifyPlatformAdmins({
    type: NotificationType.REGISTRATION_RECEIVED,
    title: 'Nouvelle demande d’inscription',
    body: `${dto.organizationName} · ${dto.type === 'SUPPLIER' ? 'Fournisseur' : 'Restaurant'} · ${dto.email}`,
    link: '/admin/inscriptions',
  });
  return { message: "Votre demande a été transmise à l'administrateur. Vous recevrez la décision par e-mail." };
}

type PaymentView =
  | { status: 'ACTIVE'; organizationName: string; message: string }
  | { status: string; organizationName: string; type: string; amount: 0; currency: 'TND'; demo: true; expiresAt: Date | undefined };

async function loadPayable(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new AppError(404, 'NOT_FOUND', 'Lien de paiement introuvable.');
  const row = await RegistrationModel.findOne({ paymentTokenHash: hash(token) }).select('+passwordHash +credentialPayload');
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Lien de paiement introuvable.');
  return row;
}

function assertPayable(row: { status: string; paymentExpiresAt?: Date | null }) {
  if (!['AWAITING_PAYMENT', 'PROCESSING'].includes(row.status)) {
    throw new AppError(409, 'INVALID_STATUS', 'Cette demande ne peut pas être réglée.');
  }
  if (!row.paymentExpiresAt || row.paymentExpiresAt < new Date()) {
    throw new AppError(410, 'PAYMENT_EXPIRED', "Ce lien a expiré. Contactez l'administrateur pour obtenir un nouveau lien.");
  }
}

export async function getDemoPayment(token: string): Promise<PaymentView> {
  const row = await loadPayable(token);
  if (row.status === 'ACTIVE') {
    return { status: 'ACTIVE', organizationName: row.organizationName, message: 'Ce paiement de démonstration a déjà été validé.' };
  }
  assertPayable(row);
  return { status: row.status, organizationName: row.organizationName, type: row.type, amount: 0, currency: 'TND', demo: true, expiresAt: row.paymentExpiresAt ?? undefined };
}

export async function confirmDemoPayment(token: string, outcome: 'success' | 'failed', req: NextRequest) {
  let row = await loadPayable(token);
  if (row.status === 'ACTIVE') return { status: 'ACTIVE', message: 'Ce paiement de démonstration a déjà été validé.' };
  assertPayable(row);
  if (outcome === 'failed') return { status: row.status, message: 'Paiement démo échoué : aucun accès activé. Vous pouvez réessayer.' };

  // Verrou temporaire : un seul traitement a la fois, reprise possible apres 2 minutes.
  const locked = await RegistrationModel.findOneAndUpdate(
    { _id: row._id, $or: [{ status: 'AWAITING_PAYMENT' }, { status: 'PROCESSING', processingAt: { $lt: new Date(Date.now() - LOCK_MS) } }] },
    { $set: { status: RegistrationStatus.PROCESSING, processingAt: new Date() } },
    { new: true },
  ).select('+passwordHash +credentialPayload');
  if (!locked) throw new AppError(409, 'PAYMENT_PROCESSING', 'La validation est déjà en cours. Actualisez dans un instant.');
  row = locked;

  try {
    if (!row.passwordHash) {
      const password = `Rs9!${randomBytes(15).toString('base64url')}`;
      const prepared = await RegistrationModel.findByIdAndUpdate(
        row._id,
        { $set: { passwordHash: await hashPassword(password), credentialPayload: encryptPayload(credentialsMail(row.firstName, row.email, password)) } },
        { new: true },
      ).select('+passwordHash +credentialPayload');
      if (!prepared) throw new AppError(404, 'NOT_FOUND', 'Demande introuvable.');
      row = prepared;
    }
    const orgId = row.provisionOrganizationId;
    const userId = row.provisionUserId;
    const slug = `${slugify(row.organizationName) || 'restaurant'}-${orgId.slice(0, 6)}`;
    await OrganizationModel.updateOne(
      { _id: orgId },
      { $setOnInsert: {
        type: row.type, name: row.organizationName, status: OrganizationStatus.ACTIVE, phone: row.phone, address: row.address,
        activity: row.activity, contactEmail: row.email, ...(row.type === 'RESTAURANT' ? { slug } : {}),
      } },
      { upsert: true },
    );
    await UserModel.updateOne(
      { _id: userId },
      { $setOnInsert: {
        email: row.email, firstName: row.firstName, lastName: row.lastName, phone: row.phone, passwordHash: row.passwordHash,
        isActive: true, isPlatformAdmin: false, mustChangePassword: true, registrationId: row._id,
      } },
      { upsert: true },
    );
    await MembershipModel.updateOne(
      { _id: row.provisionMembershipId },
      { $setOnInsert: { userId, organizationId: orgId, role: row.type === 'RESTAURANT' ? 'PATRON' : 'FOURNISSEUR', status: MembershipStatus.ACTIVE, delegations: [] } },
      { upsert: true },
    );
    if (row.type === 'RESTAURANT') {
      const { _id, ...defaults } = defaultRestaurantSettings(orgId);
      await RestaurantSettingsModel.updateOne({ _id }, { $setOnInsert: defaults }, { upsert: true });
    }
    const message = await queueMail(row._id, 'credentials', row.email, 'RestoStock — Votre accès et votre mot de passe provisoire', decryptPayload(row.credentialPayload as string));
    await RegistrationModel.updateOne(
      { _id: row._id, status: RegistrationStatus.PROCESSING },
      { $set: { status: RegistrationStatus.ACTIVE, paidAt: new Date() }, $unset: { passwordHash: 1, credentialPayload: 1 } },
    );
    await recordAudit({
      auth: { userId: '', firstName: 'Paiement', lastName: 'de démonstration', role: null },
      organizationId: orgId,
      action: AuditAction.ONBOARDING_DEMO_PAYMENT_CONFIRMED,
      target: { type: 'REGISTRATION', id: row._id, label: row.organizationName },
      details: { demo: true, amount: 0, currency: 'TND' },
      ip: clientIp(req),
    });
    await deliverMail(message._id);
    return { status: 'ACTIVE', message: 'Paiement de démonstration validé. Les identifiants ont été préparés pour votre adresse e-mail.' };
  } catch (error) {
    await RegistrationModel.updateOne({ _id: row._id, status: RegistrationStatus.PROCESSING }, { $set: { status: RegistrationStatus.AWAITING_PAYMENT } });
    if (isDuplicateKey(error)) throw new AppError(409, 'EMAIL_TAKEN', "Cette adresse est déjà associée à un compte. Contactez l'administrateur.");
    throw error;
  }
}

// ----------------------------------------------------------- super admin

async function dispatchDecisionMail(row: { _id: string; status: string; email: string; decisionPayload?: string | null }) {
  const approved = row.status === RegistrationStatus.AWAITING_PAYMENT;
  const message = await queueMail(
    row._id, approved ? 'payment' : 'rejected', row.email,
    approved ? 'RestoStock — Votre demande est acceptée' : 'RestoStock — Décision concernant votre inscription',
    decryptPayload(row.decisionPayload as string),
  );
  await deliverMail(message._id);
}

export async function listRegistrations() {
  const [items, pendingCount] = await Promise.all([
    RegistrationModel.find().sort({ createdAt: -1 }).limit(100).lean(),
    RegistrationModel.countDocuments({ status: RegistrationStatus.PENDING }),
  ]);
  return { items: items.map(view), pendingCount };
}

export async function decideRegistration(auth: AuthContext, id: string, decision: 'approve' | 'reject', reason: string | null, req: NextRequest) {
  const existing = await RegistrationModel.findById(id);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Demande introuvable.');
  const approved = decision === 'approve';
  const token = randomBytes(32).toString('hex');
  const payload = approved ? paymentMail(existing.firstName, existing.organizationName, token) : rejectedMail(existing.firstName, existing.organizationName, reason as string);
  const row = await RegistrationModel.findOneAndUpdate(
    { _id: existing._id, status: RegistrationStatus.PENDING },
    { $set: {
      status: approved ? RegistrationStatus.AWAITING_PAYMENT : RegistrationStatus.REJECTED,
      reason: approved ? null : reason, decidedAt: new Date(), decidedByUserId: auth.userId, decisionPayload: encryptPayload(payload),
      ...(approved ? { paymentTokenHash: hash(token), paymentExpiresAt: new Date(Date.now() + PAYMENT_TTL_MS) } : {}),
    } },
    { new: true },
  ).select('+decisionPayload');
  if (!row) throw new AppError(409, 'INVALID_STATUS', 'Une décision a déjà été prise. Actualisez la liste.');
  await recordAudit({
    auth, organizationId: null,
    action: approved ? AuditAction.REGISTRATION_APPROVED : AuditAction.REGISTRATION_REJECTED,
    target: { type: 'REGISTRATION', id: row._id, label: row.organizationName },
    details: approved ? {} : { reason },
    ip: clientIp(req),
  });
  await dispatchDecisionMail(row);
  return { registration: view(row.toObject()) };
}

export async function resendDecisionMail(id: string) {
  const row = await RegistrationModel.findById(id).select('+decisionPayload');
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Demande introuvable.');
  if (![RegistrationStatus.AWAITING_PAYMENT, RegistrationStatus.REJECTED].includes(row.status as never)) {
    throw new AppError(409, 'INVALID_STATUS', "Cette demande n'attend pas un e-mail de décision.");
  }
  await dispatchDecisionMail(row);
  return { message: "Tentative d'envoi terminée." };
}

export async function listRegistrationMails() {
  return { mode: process.env.MAIL_MODE, items: await OnboardingMailModel.find().sort({ createdAt: -1 }).limit(100).lean() };
}

export async function readRegistrationMail(id: string) {
  if (process.env.MAIL_MODE !== 'demo') throw new AppError(403, 'FORBIDDEN', 'Le contenu des e-mails est consultable seulement en mode démo.');
  const row = await OnboardingMailModel.findById(id).select('+payload');
  if (!row) throw new AppError(404, 'NOT_FOUND', 'E-mail introuvable.');
  return { id: row._id, to: row.to, subject: row.subject, ...decryptPayload(row.payload) };
}

export async function retryRegistrationMail(id: string) {
  if (!(await OnboardingMailModel.exists({ _id: id }))) throw new AppError(404, 'NOT_FOUND', 'E-mail introuvable.');
  await deliverMail(id);
  return { message: "Tentative d'envoi terminée." };
}
