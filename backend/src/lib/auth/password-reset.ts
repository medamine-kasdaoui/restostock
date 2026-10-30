import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User, Session, Registration, PublicApiRateLimit, AuditLog } from '../../models';
import { PasswordRecoveryMail } from '../../models/password-recovery';
import { decryptPayload, encryptPayload, sendBrandedMail, appUrl } from '../onboarding/mail';
import { brandedEmail } from '../onboarding/templates';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const VALID_TOKEN = /^[a-f0-9]{64}$/;
export const RECOVERY_MESSAGE = 'Si un compte correspond à cette adresse, vous recevrez un lien pour réinitialiser votre mot de passe.';
const responseJobs = new WeakMap<Response, string>();
export const recoveryMailJobFor = (response: Response) => responseJobs.get(response);
const invalidMessage = 'Ce lien est invalide, expiré ou déjà utilisé. Demandez un nouveau lien.';
const privateHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
async function eligible(user: any) {
  return Boolean(user?.isActive && (!user.registrationId || await Registration.exists({ _id: user.registrationId, status: 'ACTIVE' })));
}
function resetMessage(name: string, token: string) {
  const url = `${appUrl()}/reinitialiser-mot-de-passe/${token}`;
  return brandedEmail('Réinitialisez votre mot de passe', `Bonjour ${name}, nous avons reçu une demande pour choisir un nouveau mot de passe pour votre compte RestoStock.`, `<p style="line-height:1.7;color:#475569">Ce lien personnel est valable 30 minutes et ne peut être utilisé qu’une fois.</p><p style="margin:24px 0"><a href="${url}" style="display:inline-block;padding:14px 22px;border-radius:8px;background:#0f766e;color:white;text-decoration:none;font-weight:bold">Choisir un nouveau mot de passe</a></p><p style="font-size:13px;line-height:1.6;color:#64748b">Vous n’avez pas demandé cette modification ? Ignorez cet e-mail. Votre mot de passe actuel reste inchangé.</p>`, `Bonjour ${name},\nChoisissez un nouveau mot de passe : ${url}\nCe lien expire dans 30 minutes et ne peut être utilisé qu’une fois.\nSi vous n’avez pas fait cette demande, ignorez ce message.`);
}
function changedMessage(name: string) {
  return brandedEmail('Votre mot de passe a été modifié', `Bonjour ${name}, le mot de passe de votre compte RestoStock vient d’être réinitialisé.`, '<p style="line-height:1.7;color:#475569">Toutes vos sessions ont été fermées. Connectez-vous à nouveau avec votre nouveau mot de passe.</p><p style="line-height:1.7;color:#475569">Si vous n’êtes pas à l’origine de cette action, contactez le responsable de votre organisation ou l’administrateur de la plateforme.</p>', `Bonjour ${name},\nVotre mot de passe a été réinitialisé. Toutes vos sessions ont été fermées.\nSi vous n’êtes pas à l’origine de cette action, contactez votre responsable ou l’administrateur.`);
}
async function emailBudget(email: string) {
  const window = Math.floor(Date.now() / 3600000);
  const _id = digest(`recovery-email\0${email}\0${window}`);
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 2) * 3600000) } };
  let bucket: any;
  try { bucket = await PublicApiRateLimit.findOneAndUpdate({ _id }, update, { upsert: true, new: true }); }
  catch (e: any) { if (e.code !== 11000) throw e; bucket = await PublicApiRateLimit.findOneAndUpdate({ _id }, { $inc: { count: 1 } }, { new: true }); }
  return Boolean(bucket && bucket.count <= 3);
}
export async function handlePasswordReset(request: Request, path: string[], deps: any) {
  const { fail, json, body } = deps;
  if (path.length === 2 && request.method === 'POST') {
    const b = await body(request);
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'VALIDATION_ERROR', 'Saisissez une adresse e-mail valide.', { email: 'Adresse e-mail invalide.' });
    // Same persisted work for existing and unknown addresses; account lookup and SMTP happen AFTER the response.
    const job = await emailBudget(email) ? await PasswordRecoveryMail.create({ kind: 'RESET', emailPayload: encryptPayload({ text: email, html: '' }) }) : null;
    const response = json({ message: RECOVERY_MESSAGE }, 202, privateHeaders);
    if (job) responseJobs.set(response, job.id);
    return response;
  }
  if (path.length === 3 && path[2] !== 'confirm' && request.method === 'GET') {
    if (!VALID_TOKEN.test(path[2])) return fail(410, 'INVALID_RESET_LINK', invalidMessage);
    const user = await User.findOne({ passwordResetTokenHash: digest(path[2]), passwordResetExpiresAt: { $gt: new Date() } });
    if (!(await eligible(user))) return fail(410, 'INVALID_RESET_LINK', invalidMessage);
    return json({ valid: true }, 200, privateHeaders);
  }
  if (path.length !== 3 || path[2] !== 'confirm' || request.method !== 'POST') return fail(404, 'NOT_FOUND', 'Action introuvable.');
  const b = await body(request);
  const token = typeof b.token === 'string' ? b.token : '';
  if (!VALID_TOKEN.test(token)) return fail(410, 'INVALID_RESET_LINK', invalidMessage);
  const password = typeof b.newPassword === 'string' ? b.newPassword : '';
  if (password.length < 10 || Buffer.byteLength(password, 'utf8') > 72 || !/[a-z]/i.test(password) || !/[0-9]/.test(password)) return fail(400, 'VALIDATION_ERROR', 'Le mot de passe doit contenir au moins 10 caractères, une lettre et un chiffre (72 octets maximum).', { newPassword: 'Vérifiez la longueur, les lettres et les chiffres du mot de passe.' });
  const tokenHash = digest(token);
  const user: any = await User.findOne({ passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() } }).select('+passwordHash');
  if (!(await eligible(user))) return fail(410, 'INVALID_RESET_LINK', invalidMessage);
  const notification = encryptPayload(changedMessage(user.firstName));
  const updated: any = await User.findOneAndUpdate({ _id: user._id, isActive: true, passwordHash: user.passwordHash, passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() } }, {
    $set: { passwordHash: await bcrypt.hash(password, 12), mustChangePassword: false },
    $inc: { authVersion: 1 }, $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
  }, { new: true });
  if (!updated) return fail(410, 'INVALID_RESET_LINK', invalidMessage);
  // authVersion is changed in the SAME atomic update, so even a crash here cannot keep an old session valid.
  await Session.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  const notice = await PasswordRecoveryMail.create({ kind: 'CHANGED', userId: user._id, emailPayload: encryptPayload({ text: user.email, html: '' }), preparedPayload: notification });
  await AuditLog.create({ actorUserId: user.id, actorName: `${user.firstName} ${user.lastName}`, actorRole: 'ACCOUNT_RECOVERY', action: 'PASSWORD_RESET_COMPLETED', targetType: 'USER', targetId: user.id });
  const response = json({ message: 'Votre mot de passe a été réinitialisé. Vous pouvez maintenant vous connecter.' }, 200, privateHeaders);
  responseJobs.set(response, notice.id);
  return response;
}
async function processJob(job: any) {
  try {
    const email = decryptPayload(job.emailPayload).text;
    if (job.kind === 'RESET') {
      let user: any = await User.findOne({ email }).select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt');
      if (!(await eligible(user))) { await PasswordRecoveryMail.updateOne({ _id: job.id }, { $set: { status: 'DONE' }, $unset: { preparedPayload: 1 } }); return; }
      if (!job.preparedPayload) {
        const token = randomBytes(32).toString('hex');
        const preparedPayload = encryptPayload(resetMessage(user.firstName, token));
        const tokenHash = digest(token);
        const expiresAt = new Date(Date.now() + 30 * 60000);
        const written = await User.updateOne({ _id: user._id, passwordHash: user.passwordHash, isActive: true }, { $set: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt } });
        if (!written.modifiedCount) { await PasswordRecoveryMail.updateOne({ _id: job.id }, { $set: { status: 'DONE' } }); return; }
        job = await PasswordRecoveryMail.findByIdAndUpdate(job.id, { $set: { userId: user._id, tokenHash, preparedPayload } }, { new: true }).select('+emailPayload +preparedPayload +tokenHash');
        user = await User.findById(user.id).select('+passwordResetTokenHash +passwordResetExpiresAt');
      }
      if (user.passwordResetTokenHash !== job.tokenHash || !user.passwordResetExpiresAt || user.passwordResetExpiresAt <= new Date()) { await PasswordRecoveryMail.updateOne({ _id: job.id }, { $set: { status: 'DONE' }, $unset: { preparedPayload: 1 } }); return; }
    }
    if (process.env.MAIL_MODE === 'demo') { await PasswordRecoveryMail.updateOne({ _id: job.id }, { $set: { status: 'DEMO' } }); return; }
    if (process.env.MAIL_MODE !== 'smtp' || !process.env.SMTP_HOST || !process.env.SMTP_USER) throw new Error('SMTP_NOT_CONFIGURED');
    await sendBrandedMail(job.id, email, job.kind === 'RESET' ? 'RestoStock — Réinitialisation de votre mot de passe' : 'RestoStock — Votre mot de passe a été modifié', decryptPayload(job.preparedPayload));
    await PasswordRecoveryMail.updateOne({ _id: job.id }, { $set: { status: 'SENT' }, $unset: { preparedPayload: 1, emailPayload: 1 } });
  } catch {
    await PasswordRecoveryMail.updateOne({ _id: job.id }, { $set: { status: 'FAILED' } });
  }
}
/** HTTP routes pass their exact job ID; concurrent requests each process their own persisted task. */
export async function processPasswordResetMailJobs(jobId?: string) {
  const processedIds: string[] = [];
  for (let i = 0; i < (jobId ? 1 : 10); i++) {
    const job = await PasswordRecoveryMail.findOneAndUpdate({ ...(jobId ? { _id: jobId } : { _id: { $nin: processedIds } }), expiresAt: { $gt: new Date() }, attempts: { $lt: 3 }, $or: [{ status: { $in: ['QUEUED', 'FAILED'] } }, { status: 'PROCESSING', lockedAt: { $lt: new Date(Date.now() - 120000) } }] }, { $set: { status: 'PROCESSING', lockedAt: new Date() }, $inc: { attempts: 1 } }, { sort: { createdAt: 1 }, new: true }).select('+emailPayload +preparedPayload +tokenHash');
    if (!job) break;
    processedIds.push(job.id);
    await processJob(job);
  }
}
