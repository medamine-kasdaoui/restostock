import type { ClientSession } from 'mongoose';
import type { AuthContext } from '../lib/auth-context';
import { PLATFORM_ADMIN_ROLE } from '../lib/permissions';
import type { Page } from '../lib/pagination';
import type { AuditQueryDto } from '../dto/audit-query.dto';
import { AuditLogModel, type AuditLog } from '../models/audit-log';

export interface AuditEntryInput {
  /** Auteur : la personne connectee (absent pour une action systeme). */
  auth?: Pick<AuthContext, 'userId' | 'firstName' | 'lastName' | 'role'> | null;
  /** Organisation qui verra la ligne dans son historique. */
  organizationId: string | null;
  action: string;
  target?: { type: string; id?: string | null; label?: string | null };
  details?: Record<string, unknown>;
  ip?: string | null;
}

/** Toute cle dont le nom ressemble a un secret est remplacee, meme si un appelant se trompe. */
const SECRET_KEY = /pass|token|secret|hash|cookie|authorization/i;

export function sanitizeDetails(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[profondeur max]';
  if (Array.isArray(value)) return value.map((v) => sanitizeDetails(v, depth + 1));
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEY.test(k) ? '[masque]' : sanitizeDetails(v, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Enregistre une action. Passez `session` quand l'action fait partie d'une
 * transaction : la ligne d'historique est alors annulee si l'action echoue.
 * Port fidele de backend/src/audit/audit.service.ts.
 */
export async function recordAudit(entry: AuditEntryInput, session?: ClientSession): Promise<void> {
  await AuditLogModel.create(
    [
      {
        actorUserId: entry.auth?.userId ?? null,
        actorName: entry.auth ? `${entry.auth.firstName} ${entry.auth.lastName}`.slice(0, 170) : null,
        actorRole: entry.auth?.role ?? null,
        organizationId: entry.organizationId,
        action: entry.action,
        targetType: entry.target?.type ?? null,
        targetId: entry.target?.id ?? null,
        targetLabel: entry.target?.label?.slice(0, 200) ?? null,
        details: entry.details ? (sanitizeDetails(entry.details) as Record<string, unknown>) : null,
        ip: entry.ip ?? null,
      },
    ],
    { session },
  );
}

/**
 * Historique visible :
 * - patron : les lignes de SON organisation ;
 * - admin technique : les actions faites par des admins techniques
 *   (il ne lit pas l'activite interne des restaurants).
 */
export async function listAudit(auth: AuthContext, query: AuditQueryDto): Promise<Page<AuditLog & { id: string }>> {
  const filter: Record<string, unknown> = {};
  if (auth.isPlatformAdmin) {
    filter.actorRole = PLATFORM_ADMIN_ROLE;
  } else {
    filter.organizationId = auth.organizationId;
  }
  if (query.action) filter.action = query.action;
  if (query.search) {
    // Echappement des meta-caracteres regex : la saisie utilisateur ne peut pas
    // fabriquer un motif (equivalent du neutraliseur de jokers SQL avant).
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ actorName: rx }, { targetLabel: rx }];
  }
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = new Date(query.from);
    if (query.to) range.$lt = new Date(query.to);
    filter.createdAt = range;
  }

  const skip = (query.page - 1) * query.pageSize;
  // Tri chronologique inverse, `_id` comme departage, puis pagination —
  // equivalent du ORDER BY createdAt DESC, id DESC de l'ancienne version SQL.
  const [items, total] = await Promise.all([
    AuditLogModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .lean(),
    AuditLogModel.countDocuments(filter),
  ]);
  // .lean() : map `id` explicitement (pas de virtual sur les documents plats).
  return { items: items.map((e) => ({ ...e, id: String(e._id) })), total, page: query.page, pageSize: query.pageSize };
}

/** Neutralise les meta-caracteres de regex saisis par l'utilisateur. */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
