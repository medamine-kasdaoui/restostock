import type { NextRequest } from 'next/server';
import type { ClientSession } from 'mongoose';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { Errors } from '../lib/errors';
import type { Page } from '../lib/pagination';
import { plain } from '../lib/mongoose';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { escapeRegex, recordAudit } from './audit';
import { isDuplicateKey, withTransaction } from './transaction';
import { CategoryModel, type Category } from '../models/category';
import { IngredientModel } from '../models/ingredient';

/** Categories du restaurant actif, avec le nombre d'ingredients rattaches. */
export interface CategoryView {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  ingredientsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export async function listCategories(
  auth: OrganizationAuthContext,
  query: { page: number; pageSize: number; search?: string },
): Promise<Page<CategoryView>> {
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (query.search) filter.name = new RegExp(escapeRegex(query.search), 'i');

  const skip = (query.page - 1) * query.pageSize;
  const [rows, total] = await Promise.all([
    // Actives d'abord (false < true), puis alphabetique.
    CategoryModel.find(filter).sort({ active: -1, name: 1 }).skip(skip).limit(query.pageSize),
    CategoryModel.countDocuments(filter),
  ]);

  // Compte les ingredients actifs rattaches (une seule requete pour la page).
  const counts = rows.length
    ? await IngredientModel.aggregate<{ _id: string; n: number }>([
        {
          $match: {
            organizationId: auth.organizationId,
            active: true,
            categoryId: { $in: rows.map((c) => c._id) },
          },
        },
        { $group: { _id: '$categoryId', n: { $sum: 1 } } },
      ])
    : [];
  const countMap = new Map(counts.map((r) => [r._id, r.n]));

  return {
    items: rows.map((c) => toView(c, countMap.get(c._id) ?? 0)),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

/** Toutes les categories actives (listes deroulantes des formulaires). */
export async function categoryOptions(
  auth: OrganizationAuthContext,
): Promise<Array<{ id: string; name: string }>> {
  const rows = await CategoryModel.find({ organizationId: auth.organizationId, active: true }).sort({ name: 1 });
  return rows.map((c) => ({ id: c._id, name: c.name }));
}

export async function createCategory(
  auth: OrganizationAuthContext,
  dto: { name: string; description?: string },
  req: NextRequest,
): Promise<CategoryView> {
  const existing = await CategoryModel.findOne({ organizationId: auth.organizationId, name: dto.name });
  if (existing) throw Errors.conflict('CATEGORY_EXISTS', `Une catégorie nommée « ${dto.name} » existe déjà.`);
  let category: Category;
  try {
    category = await CategoryModel.create({
      organizationId: auth.organizationId,
      name: dto.name,
      description: dto.description ?? null,
      active: true,
    });
  } catch (e) {
    // Course avec une creation simultanee : l'index unique a gagne.
    if (isDuplicateKey(e)) {
      throw Errors.conflict('CATEGORY_EXISTS', `Une catégorie nommée « ${dto.name} » existe déjà.`);
    }
    throw e;
  }
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STOCK_CATEGORY_CREATED,
    target: { type: 'CATEGORY', id: category._id, label: category.name },
    ip: clientIp(req),
  });
  return toView(category);
}

export async function updateCategory(
  auth: OrganizationAuthContext,
  id: string,
  dto: { name?: string; description?: string; active?: boolean },
  req: NextRequest,
): Promise<CategoryView> {
  return withTransaction(async (session) => {
    const category = await findInOrganization(session, auth, id);
    if (dto.name && dto.name !== category.name) {
      const clash = await CategoryModel.findOne({
        organizationId: auth.organizationId,
        name: dto.name,
        _id: { $ne: category._id },
      }).session(session);
      if (clash) throw Errors.conflict('CATEGORY_EXISTS', `Une catégorie nommée « ${dto.name} » existe déjà.`);
    }
    const patch: Record<string, unknown> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.active !== undefined) patch.active = dto.active;
    if (Object.keys(patch).length === 0) return toView(category);
    await CategoryModel.updateOne({ _id: category._id }, { $set: patch }, { session });
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.STOCK_CATEGORY_UPDATED,
        target: { type: 'CATEGORY', id: category._id, label: (patch.name as string) ?? category.name },
        details: { changes: dto },
        ip: clientIp(req),
      },
      session,
    );
    return toView({ ...plain(category), ...patch } as Category);
  });
}

async function findInOrganization(
  session: ClientSession | undefined,
  auth: OrganizationAuthContext,
  id: string,
): Promise<Category> {
  const found = await CategoryModel.findOne({ _id: id, organizationId: auth.organizationId }).session(session ?? null);
  // 404 et pas 403 : ne pas reveler l'existence d'une categorie d'un autre restaurant.
  if (!found) throw Errors.notFound('Catégorie introuvable.');
  return found;
}

function toView(c: Category, ingredientsCount = 0): CategoryView {
  return {
    id: c._id,
    name: c.name,
    description: c.description ?? null,
    active: c.active,
    ingredientsCount,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}
