/**
 * Connexion avec MetaMask (« Sign-In with Ethereum », EIP-4361).
 *
 * 1. Le navigateur demande un message a signer pour son adresse (challenge).
 * 2. MetaMask le signe : la signature prouve la possession de la cle privee,
 *    sans mot de passe RestoStock ni transaction (aucun frais).
 * 3. Le serveur verifie la signature, consomme le nonce et ouvre une session
 *    pour l'utilisateur qui a lie cette adresse, avec les memes controles
 *    qu'une connexion par mot de passe (compte actif, organisation active...).
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { NextRequest } from 'next/server';
import { getAddress, isAddress, verifyMessage } from 'ethers';
import type { AuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { AuditAction } from '../lib/audit-actions';
import { loadEnv } from '../lib/env';
import { AuthWalletModel } from '../models/auth-wallet';
import { WalletChallengeModel } from '../models/wallet-challenge';
import { UserModel } from '../models/user';
import { recordAudit } from './audit';
import { openSession } from './auth';
import { isDuplicateKey } from './transaction';

const CHALLENGE_TTL_MS = 5 * 60_000;
type Purpose = 'LOGIN' | 'LINK';

const invalid = (field: string, message: string) => new AppError(400, 'VALIDATION_ERROR', message, { [field]: message });
const badSignature = () => new AppError(401, 'WALLET_SIGNATURE_INVALID', 'Signature MetaMask invalide ou expirée. Recommencez.');

function address(value: unknown) {
  if (typeof value !== 'string' || !isAddress(value)) throw invalid('address', 'Adresse Ethereum invalide.');
  return getAddress(value);
}

/** Origine de la page qui demande la signature : MetaMask compare ce domaine a l'onglet. */
function origin(req: NextRequest) {
  const allowed = loadEnv().frontendOrigin.split(',').map(o => o.trim()).filter(Boolean);
  const requested = req.headers.get('origin');
  return new URL(requested && allowed.includes(requested) ? requested : allowed[0]);
}

function chainId() {
  try {
    const raw = JSON.parse(readFileSync(loadEnv().trace.deploymentFile, 'utf8')) as { chainId?: number };
    return Number.isInteger(raw.chainId) ? raw.chainId! : 1;
  } catch { return 1; }
}

/** Message EIP-4361 a faire signer ; conserve cote serveur jusqu'a la verification. */
export async function createChallenge(req: NextRequest, body: Record<string, unknown>, auth: AuthContext | null) {
  const addr = address(body.address);
  const purpose: Purpose = body.purpose === 'LINK' ? 'LINK' : 'LOGIN';
  if (purpose === 'LINK' && !auth) throw Errors.unauthenticated();
  const url = origin(req);
  const nonce = randomBytes(16).toString('hex');
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + CHALLENGE_TTL_MS);
  const statement = purpose === 'LOGIN'
    ? 'Connexion à RestoStock. Cette signature ne coûte rien et n’autorise aucune transaction.'
    : `Lier ce compte MetaMask à l’utilisateur ${auth!.email} pour se connecter à RestoStock.`;
  const message = [
    `${url.host} wants you to sign in with your Ethereum account:`,
    addr,
    '',
    statement,
    '',
    `URI: ${url.origin}`,
    'Version: 1',
    `Chain ID: ${chainId()}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt.toISOString()}`,
    `Expiration Time: ${expiresAt.toISOString()}`,
  ].join('\n');
  await WalletChallengeModel.create({ _id: nonce, address: addr, purpose, userId: auth?.userId ?? null, message, expiresAt });
  return { nonce, message };
}

/** Consomme le nonce (usage unique) puis verifie que la signature vient bien de l'adresse. */
async function consume(body: Record<string, unknown>, purpose: Purpose, userId: string | null) {
  const addr = address(body.address);
  if (typeof body.nonce !== 'string' || !/^[0-9a-f]{32}$/.test(body.nonce)) throw badSignature();
  if (typeof body.signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(body.signature)) throw badSignature();
  const challenge = await WalletChallengeModel.findOneAndDelete({ _id: body.nonce, purpose, address: addr, userId }).lean();
  if (!challenge || challenge.expiresAt.getTime() < Date.now()) throw badSignature();
  let signer: string;
  try { signer = verifyMessage(challenge.message, body.signature); } catch { throw badSignature(); }
  if (signer !== addr) throw badSignature();
  return addr;
}

export async function walletLogin(req: NextRequest, body: Record<string, unknown>) {
  const addr = await consume(body, 'LOGIN', null);
  const link = await AuthWalletModel.findById(addr).lean();
  if (!link) {
    throw new AppError(401, 'WALLET_NOT_LINKED', 'Ce compte MetaMask n’est lié à aucun utilisateur. Connectez-vous avec votre mot de passe, puis liez-le dans « Mon compte ».');
  }
  const user = await UserModel.findById(link.userId);
  if (!user) throw badSignature();
  return openSession(user, req, 'METAMASK', { address: addr });
}

export async function getMyWallet(auth: AuthContext) {
  const link = await AuthWalletModel.findOne({ userId: auth.userId }).lean();
  return { address: link?._id ?? null };
}

export async function linkMyWallet(auth: AuthContext, body: Record<string, unknown>) {
  const addr = await consume(body, 'LINK', auth.userId);
  const taken = await AuthWalletModel.findById(addr).lean();
  if (taken && taken.userId !== auth.userId) throw Errors.conflict('WALLET_TAKEN', 'Ce compte MetaMask est déjà lié à un autre utilisateur.');
  try {
    await AuthWalletModel.deleteMany({ userId: auth.userId, _id: { $ne: addr } });
    await AuthWalletModel.updateOne({ _id: addr }, { $set: { userId: auth.userId } }, { upsert: true });
  } catch (error) {
    if (isDuplicateKey(error)) throw Errors.conflict('WALLET_TAKEN', 'Ce compte MetaMask est déjà lié à un autre utilisateur.');
    throw error;
  }
  await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.AUTH_WALLET_LINKED, target: { type: 'USER', id: auth.userId, label: addr } });
  return { address: addr };
}

export async function unlinkMyWallet(auth: AuthContext) {
  const removed = await AuthWalletModel.findOneAndDelete({ userId: auth.userId }).lean();
  if (removed) await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.AUTH_WALLET_UNLINKED, target: { type: 'USER', id: auth.userId, label: removed._id } });
  return { address: null };
}
