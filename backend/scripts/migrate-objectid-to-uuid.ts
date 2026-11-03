/**
 * Copy a local legacy MongoDB database to a new database using UUID string IDs.
 * The source database is read-only and is never modified.
 *
 * Preview:
 *   npx tsx scripts/migrate-objectid-to-uuid.ts --target=restostock_main_migrated
 * Apply after reviewing the preview:
 *   npx tsx scripts/migrate-objectid-to-uuid.ts --target=restostock_main_migrated --apply
 */
import 'dotenv/config';
import { createHash } from 'node:crypto';
import mongoose, { type Model } from 'mongoose';
import * as appModels from '../src/models/index.ts';

const sourceUri = process.env.MONGODB_URI;
const targetName = process.argv.find((value) => value.startsWith('--target='))?.slice('--target='.length);
const apply = process.argv.includes('--apply');

if (!sourceUri || !targetName || !/^[a-zA-Z0-9_-]{1,63}$/.test(targetName)) {
  throw new Error('MONGODB_URI et --target=nom_base sont obligatoires.');
}
if (process.env.NODE_ENV === 'production') throw new Error('Migration locale interdite en production.');

const sourceUrl = new URL(sourceUri);
if (!['localhost', '127.0.0.1', '[::1]'].includes(sourceUrl.hostname)) {
  throw new Error('La migration est limitée à une base MongoDB locale.');
}
const sourceName = sourceUrl.pathname.replace(/^\//, '');
if (sourceName === targetName) throw new Error('La base cible doit être différente de la source.');

const modelsByCollection = new Map<string, Model<any>>();
for (const candidate of Object.values(appModels) as any[]) {
  if (candidate?.schema && candidate?.collection?.name) {
    modelsByCollection.set(candidate.collection.name, candidate);
  }
}
// These two collections intentionally keep Mongo-generated ObjectIds as their
// private log-row keys in the current application models.
const objectIdRootCollections = new Set(['audit_logs', 'login_attempts']);
const targetCollectionName = (name: string) => name === 'stock_movements' ? 'production_movements' : name;

function isObjectId(value: any): boolean {
  return value?._bsontype === 'ObjectId' || value?._bsontype === 'ObjectID';
}

function uuidFromSeed(seed: string): string {
  const bytes = Buffer.from(createHash('sha256').update(seed).digest('hex').slice(0, 32), 'hex');
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const id = bytes.toString('hex');
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
}
function uuidForObjectId(value: any): string {
  return uuidFromSeed(`restostock-objectid-to-uuid-v1:${String(value).toLowerCase()}`);
}

function convert(value: any, preserveRootObjectId = false, root = false): any {
  if (isObjectId(value)) return preserveRootObjectId && root ? value : uuidForObjectId(value);
  if (value?._bsontype === 'Decimal128') return value.toString();
  if (!value || typeof value !== 'object' || value instanceof Date || Buffer.isBuffer(value) || value._bsontype) return value;
  if (Array.isArray(value)) return value.map((child) => convert(child));
  const out: Record<string, any> = {};
  for (const [key, child] of Object.entries(value)) {
    if (root && key === '_id' && preserveRootObjectId) {
      out[key] = child;
      continue;
    }
    // Legacy code sometimes stored references as 24-character hex strings.
    out[key] = typeof child === 'string' && /^[a-f\d]{24}$/i.test(child)
      ? uuidForObjectId(child)
      : convert(child, false, false);
  }
  return out;
}

function mergeRawAndCast(raw: any, cast: any): any {
  if (Array.isArray(raw) && Array.isArray(cast)) {
    return cast.map((item, index) => mergeRawAndCast(raw[index], item));
  }
  if (raw && cast && typeof raw === 'object' && typeof cast === 'object'
    && !raw._bsontype && !cast._bsontype && !(raw instanceof Date) && !(cast instanceof Date)
    && !Array.isArray(raw) && !Array.isArray(cast)) {
    const out = { ...raw };
    for (const [key, value] of Object.entries(cast)) out[key] = mergeRawAndCast(raw[key], value);
    return out;
  }
  return cast;
}

async function main() {
  const source = mongoose.createConnection(sourceUri, { serverSelectionTimeoutMS: 8000 });
  try {
    await source.asPromise();
    const target = source.useDb(targetName);
    const existingTarget = await target.db!.listCollections().toArray();
    if (existingTarget.length) throw new Error(`La cible ${targetName} existe déjà et n'est pas vide ; aucune donnée écrite.`);

    const sourceCollections = await source.db!.listCollections().toArray();
    const data = new Map<string, any[]>();
    const prepared = new Map<string, any[]>();
    const sourceNameByTarget = new Map<string, string>();
    for (const { name } of sourceCollections) {
      data.set(name, await source.db!.collection(name).find().toArray());
    }
    if (data.has('stock_movements') && data.has('production_movements')) {
      throw new Error('Les anciennes et nouvelles collections de mouvements coexistent ; fusion manuelle requise.');
    }

    for (const [sourceCollectionName, docs] of data) {
      const name = targetCollectionName(sourceCollectionName);
      sourceNameByTarget.set(name, sourceCollectionName);
      const Model = modelsByCollection.get(name);
      const preserveRootObjectId = objectIdRootCollections.has(name)
        || Model?.schema.path('_id')?.instance === 'ObjectId';
      const rows: any[] = [];
      for (const raw of docs) {
        const mapped = convert(raw, preserveRootObjectId, true);
        if (name === 'sessions') mapped.revokedAt = new Date();
        if (name === 'purchase_requests') {
          for (const [index, receipt] of (mapped.receipts ?? []).entries()) {
            if (!receipt.receiptId) receipt.receiptId = uuidFromSeed(`restostock-receipt-v1:${mapped._id}:${index}`);
          }
        }
        if (!Model) {
          rows.push(mapped);
          continue;
        }
        const instance = new Model(mapped);
        try {
          await instance.validate();
        } catch (validationError: any) {
          throw new Error(`Validation impossible pour ${name} (${String(mapped._id)}): ${Object.keys(validationError.errors ?? {}).join(', ')}`);
        }
        rows.push(mergeRawAndCast(mapped, instance.toObject()));
      }
      if (name === 'order_counters') {
        // Legacy databases can contain multiple counters for one restaurant/day.
        // Collapse them to the highest sequence so the current unique index can be built.
        const counters = new Map<string, any>();
        for (const row of rows) {
          const key = `${row.organizationId}:${row.businessDate}`;
          const previous = counters.get(key);
          if (!previous) counters.set(key, row);
          else previous.sequence = Math.max(Number(previous.sequence) || 0, Number(row.sequence) || 0);
        }
        rows.splice(0, rows.length, ...counters.values());
      }
      if (name === 'orders') {
        // Repair legacy duplicate display numbers while preserving every order.
        // Only duplicates are renumbered, above the existing maximum for that day.
        const groups = new Map<string, any[]>();
        for (const row of rows) {
          const key = `${row.organizationId}:${row.businessDate}`;
          groups.set(key, [...(groups.get(key) ?? []), row]);
        }
        for (const group of groups.values()) {
          group.sort((a, b) => Number(a.dailyNumber) - Number(b.dailyNumber)
            || new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime()
            || String(a._id).localeCompare(String(b._id)));
          const seen = new Set<number>();
          let next = Math.max(0, ...group.map((row) => Number(row.dailyNumber) || 0));
          for (const row of group) {
            const number = Number(row.dailyNumber);
            if (seen.has(number)) row.dailyNumber = ++next;
            seen.add(Number(row.dailyNumber));
          }
        }
      }
      prepared.set(name, rows);
    }

    const counterByDay = new Map((prepared.get('order_counters') ?? []).map((row) => [`${row.organizationId}:${row.businessDate}`, row]));
    for (const order of prepared.get('orders') ?? []) {
      const counter = counterByDay.get(`${order.organizationId}:${order.businessDate}`);
      if (counter) counter.sequence = Math.max(Number(counter.sequence) || 0, Number(order.dailyNumber) || 0);
    }

  // Ensure every membership and order still points to a migrated organization.
    const organizations = new Set((prepared.get('organizations') ?? []).map((row) => String(row._id)));
    for (const membership of prepared.get('memberships') ?? []) {
      if (!organizations.has(String(membership.organizationId))) throw new Error('Une adhésion référence une organisation absente.');
    }
    for (const order of prepared.get('orders') ?? []) {
      if (!organizations.has(String(order.organizationId))) throw new Error('Une commande référence une organisation absente.');
    }

    const summary = Object.fromEntries([...prepared].map(([name, docs]) => [name, docs.length]));
    console.log(JSON.stringify({ source: sourceName, target: targetName, collections: summary }));
    if (!apply) {
      console.log('Prévisualisation validée. Aucune donnée écrite ; ajoutez --apply pour copier vers la nouvelle base.');
    } else {
      for (const [name, docs] of prepared) {
        if (docs.length) await target.db!.collection(name).insertMany(docs, { ordered: true });
        const sourceIndexes = await source.db!.collection(sourceNameByTarget.get(name) ?? name).listIndexes().toArray().catch(() => []);
        const Model = modelsByCollection.get(name);
        const currentSchemaIndexKeys = new Set((Model?.schema.indexes() ?? []).map(([key]) => JSON.stringify(key)));
        for (const index of sourceIndexes) {
          if (index.name === '_id_') continue;
          // A current model's index definition takes precedence over a legacy
          // index with the same key (for example sparse unique organization slugs).
          if (currentSchemaIndexKeys.has(JSON.stringify(index.key))) continue;
          const { key, name: indexName, unique, sparse, expireAfterSeconds, partialFilterExpression, collation } = index;
          await target.db!.collection(name).createIndex(key, {
            name: indexName,
            ...(unique === undefined ? {} : { unique }),
            ...(sparse === undefined ? {} : { sparse }),
            ...(expireAfterSeconds === undefined ? {} : { expireAfterSeconds }),
            ...(partialFilterExpression ? { partialFilterExpression: convert(partialFilterExpression) } : {}),
            ...(collation ? { collation } : {}),
          });
        }
      }

      for (const [name, Model] of modelsByCollection) {
        for (const [key, options] of Model.schema.indexes()) {
          const indexes = await target.db!.collection(name).listIndexes().toArray().catch(() => []);
          if (indexes.some((index: any) => JSON.stringify(index.key) === JSON.stringify(key))) continue;
          await target.db!.collection(name).createIndex(key, options);
        }
      }

      for (const [name, docs] of prepared) {
        const inserted = await target.db!.collection(name).countDocuments();
        if (inserted !== docs.length) throw new Error(`Vérification du nombre de documents échouée pour ${name}.`);
      }
      console.log('Copie vérifiée. La base source reste intacte ; toutes les sessions ont été révoquées.');
    }
  } finally {
    await source.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Échec de la migration.');
  process.exitCode = 1;
});
