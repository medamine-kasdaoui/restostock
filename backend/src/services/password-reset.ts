import { createHash, randomBytes } from 'node:crypto';
import { AppError } from '../lib/errors';
import { AuditAction } from '../lib/audit-actions';
import type { PasswordResetConfirmDto, PasswordResetRequestDto } from '../dto/password-reset.dto';
import { PasswordRecoveryMailModel } from '../models/password-recovery-mail';
import { PublicRateLimitModel } from '../models/public-rate-limit';
import { RegistrationModel } from '../models/registration';
import { SessionModel } from '../models/session';
import { UserModel } from '../models/user';
import { recordAudit } from './audit';
import { appUrl, decryptPayload, encryptPayload, isSmtpConfigured, sendBrandedMail } from './mail';
import { brandedEmail } from './mail-templates';
import { hashPassword } from './password';

/**
 * Mot de passe oublie. Points de securite (voir PASSWORD_RECOVERY.md) :
 * - reponse identique pour une adresse connue ou inconnue, traitement apres la reponse ;
 * - jeton de 32 octets, seule son empreinte SHA-256 est stockee, valable 30 minutes, usage unique ;
 * - consommation du jeton + nouveau hash + authVersion++ en une seule ecriture atomique ;
 * - une reinitialisation ne reactive jamais un compte suspendu ni une inscription non terminee.
 */
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const RECOVERY_MESSAGE = 'Si un compte correspond à cette adresse, vous recevrez un lien pour réinitialiser votre mot de passe.';
const INVALID_LINK = () => new AppError(410, 'INVALID_RESET_LINK', 'Ce lien est invalide, expiré ou déjà utilisé. Demandez un nouveau lien.');
const TOKEN_TTL_MS = 30 * 60_000;

/** Compte autorise a se reconnecter : actif, et inscription terminee s'il vient d'une inscription publique. */
async function eligible(user: { isActive: boolean; registrationId?: string | null } | null): Promise<boolean> {
  if (!user?.isActive) return false;
  if (!user.registrationId) return true;
  return Boolean(await RegistrationModel.exists({ _id: user.registrationId, status: 'ACTIVE' }));
}

function resetMessage(name: string, token: string) {
  const url = `${appUrl()}/reinitialiser-mot-de-passe/${token}`;
  return brandedEmail(
    'Réinitialisez votre mot de passe',
    `Bonjour ${name}, nous avons reçu une demande pour choisir un nouveau mot de passe pour votre compte RestoStock.`,
    `<p style="line-height:1.7;color:#475569">Ce lien personnel est valable 30 minutes et ne peut être utilisé qu’une fois.</p><p style="margin:24px 0"><a href="${url}" style="display:inline-block;padding:14px 22px;border-radius:8px;background:#0f766e;color:white;text-decoration:none;font-weight:bold">Choisir un nouveau mot de passe</a></p><p style="font-size:13px;line-height:1.6;color:#64748b">Vous n’avez pas demandé cette modification ? Ignorez cet e-mail. Votre mot de passe actuel reste inchangé.</p>`,
    `Bonjour ${name},\nChoisissez un nouveau mot de passe : ${url}\nCe lien expire dans 30 minutes et ne peut être utilisé qu’une fois.\nSi vous n’avez pas fait cette demande, ignorez ce message.`,
  );
}

function changedMessage(name: string) {
  return brandedEmail(
    'Votre mot de passe a été modifié',
    `Bonjour ${name}, le mot de passe de votre compte RestoStock vient d’être réinitialisé.`,
    '<p style="line-height:1.7;color:#475569">Toutes vos sessions ont été fermées. Connectez-vous à nouveau avec votre nouveau mot de passe.</p><p style="line-height:1.7;color:#475569">Si vous n’êtes pas à l’origine de cette action, contactez le responsable de votre organisation ou l’administrateur de la plateforme.</p>',
    `Bonjour ${name},\nVotre mot de passe a été réinitialisé. Toutes vos sessions ont été fermées.\nSi vous n’êtes pas à l’origine de cette action, contactez votre responsable ou l’administrateur.`,
  );
}

/** 3 demandes par adresse et par heure (compteur en base, partage entre instances). */
async function emailBudget(email: string): Promise<boolean> {
  const window = Math.floor(Date.now() / 3_600_000);
  const _id = digest(`recovery-email\0${email}\0${window}`);
  let bucket;
  try {
    bucket = await PublicRateLimitModel.findOneAndUpdate(
      { _id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 2) * 3_600_000) } },
      { upsert: true, new: true },
    );
  } catch (e) {
    if ((e as { code?: number }).code !== 11000) throw e;
    bucket = await PublicRateLimitModel.findOneAndUpdate({ _id }, { $inc: { count: 1 } }, { new: true });
  }
  return Boolean(bucket && bucket.count <= 3);
}

/** Etape 1 : persiste un travail chiffre dans TOUS les cas ; la recherche du compte se fait apres la reponse. */
export async function requestPasswordReset(dto: PasswordResetRequestDto): Promise<{ message: string; jobId: string | null }> {
  let jobId: string | null = null;
  if (await emailBudget(dto.email)) {
    const job = await PasswordRecoveryMailModel.create({ kind: 'RESET', emailPayload: encryptPayload({ text: dto.email, html: '' }) });
    jobId = job._id;
  }
  return { message: RECOVERY_MESSAGE, jobId };
}

export async function checkResetToken(token: string): Promise<{ valid: true }> {
  if (!/^[a-f0-9]{64}$/.test(token)) throw INVALID_LINK();
  const user = await UserModel.findOne({ passwordResetTokenHash: digest(token), passwordResetExpiresAt: { $gt: new Date() } })
    .select('+passwordResetTokenHash +passwordResetExpiresAt');
  if (!(await eligible(user))) throw INVALID_LINK();
  return { valid: true };
}

/** Etape 3 : nouveau mot de passe. Ferme toutes les sessions et invalide l'ancien mot de passe. */
export async function confirmPasswordReset(dto: PasswordResetConfirmDto, ip: string | null): Promise<{ message: string; jobId: string }> {
  const tokenHash = digest(dto.token);
  const user = await UserModel.findOne({ passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() } })
    .select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt');
  if (!user || !(await eligible(user))) throw INVALID_LINK();

  const notification = encryptPayload(changedMessage(user.firstName));
  const updated = await UserModel.findOneAndUpdate(
    { _id: user._id, isActive: true, passwordHash: user.passwordHash, passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() } },
    {
      $set: { passwordHash: await hashPassword(dto.newPassword), mustChangePassword: false },
      $inc: { authVersion: 1 },
      $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
    },
    { new: true },
  );
  if (!updated) throw INVALID_LINK();
  // authVersion change dans la MEME ecriture : meme apres un arret ici, une ancienne session reste refusee.
  await SessionModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  const notice = await PasswordRecoveryMailModel.create({
    kind: 'CHANGED',
    userId: user._id,
    emailPayload: encryptPayload({ text: user.email, html: '' }),
    preparedPayload: notification,
  });
  await recordAudit({
    auth: { userId: user._id, firstName: user.firstName, lastName: user.lastName, role: null },
    organizationId: null,
    action: AuditAction.PASSWORD_RESET_COMPLETED,
    target: { type: 'USER', id: user._id, label: user.email },
    ip,
  });
  return { message: 'Votre mot de passe a été réinitialisé. Vous pouvez maintenant vous connecter.', jobId: notice._id };
}

type RecoveryJob = {
  _id: string;
  kind: 'RESET' | 'CHANGED';
  emailPayload: string;
  preparedPayload?: string | null;
  tokenHash?: string | null;
};

async function finish(id: string, status: 'DONE' | 'DEMO', dropPayload = false) {
  await PasswordRecoveryMailModel.updateOne({ _id: id }, { $set: { status }, ...(dropPayload ? { $unset: { preparedPayload: 1 } } : {}) });
}

async function processJob(job: RecoveryJob): Promise<void> {
  try {
    const email = decryptPayload(job.emailPayload).text;
    if (job.kind === 'RESET') {
      const user = await UserModel.findOne({ email }).select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt');
      if (!user || !(await eligible(user))) return finish(job._id, 'DONE', true);
      if (!job.preparedPayload) {
        const token = randomBytes(32).toString('hex');
        const preparedPayload = encryptPayload(resetMessage(user.firstName, token));
        const tokenHash = digest(token);
        const written = await UserModel.updateOne(
          { _id: user._id, passwordHash: user.passwordHash, isActive: true },
          { $set: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: new Date(Date.now() + TOKEN_TTL_MS) } },
        );
        if (!written.modifiedCount) return finish(job._id, 'DONE');
        const saved = await PasswordRecoveryMailModel.findByIdAndUpdate(
          job._id,
          { $set: { userId: user._id, tokenHash, preparedPayload } },
          { new: true },
        ).select('+emailPayload +preparedPayload +tokenHash');
        if (saved) job = saved.toObject() as unknown as RecoveryJob;
      }
      // Avant envoi : le lien ne doit etre ni utilise, ni remplace, ni expire.
      const current = await UserModel.findById(user._id).select('+passwordResetTokenHash +passwordResetExpiresAt');
      if (current?.passwordResetTokenHash !== job.tokenHash || !current?.passwordResetExpiresAt || current.passwordResetExpiresAt <= new Date()) {
        return finish(job._id, 'DONE', true);
      }
    }
    if (process.env.MAIL_MODE === 'demo') return finish(job._id, 'DEMO');
    if (!isSmtpConfigured()) throw new Error('SMTP_NOT_CONFIGURED');
    await sendBrandedMail(
      job._id,
      email,
      job.kind === 'RESET' ? 'RestoStock — Réinitialisation de votre mot de passe' : 'RestoStock — Votre mot de passe a été modifié',
      decryptPayload(job.preparedPayload as string),
    );
    await PasswordRecoveryMailModel.updateOne({ _id: job._id }, { $set: { status: 'SENT' }, $unset: { preparedPayload: 1, emailPayload: 1 } });
  } catch {
    await PasswordRecoveryMailModel.updateOne({ _id: job._id }, { $set: { status: 'FAILED' } });
  }
}

/**
 * Traite le travail precis d'une reponse HTTP (jobId), ou jusqu'a 10 taches en attente (script mail:recovery).
 * Trois tentatives maximum par tache ; un verrou de 2 minutes permet de reprendre une tache interrompue.
 */
export async function processPasswordResetMailJobs(jobId?: string): Promise<void> {
  const processed: string[] = [];
  for (let i = 0; i < (jobId ? 1 : 10); i++) {
    const job = await PasswordRecoveryMailModel.findOneAndUpdate(
      {
        ...(jobId ? { _id: jobId } : { _id: { $nin: processed } }),
        expiresAt: { $gt: new Date() },
        attempts: { $lt: 3 },
        $or: [{ status: { $in: ['QUEUED', 'FAILED'] } }, { status: 'PROCESSING', lockedAt: { $lt: new Date(Date.now() - 120_000) } }],
      },
      { $set: { status: 'PROCESSING', lockedAt: new Date() }, $inc: { attempts: 1 } },
      { sort: { createdAt: 1 }, new: true },
    ).select('+emailPayload +preparedPayload +tokenHash');
    if (!job) break;
    processed.push(job._id);
    await processJob(job.toObject() as unknown as RecoveryJob);
  }
}
