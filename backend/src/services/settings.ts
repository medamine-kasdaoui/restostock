import type { NextRequest } from 'next/server';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { OrganizationType } from '../lib/permissions';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { plain } from '../lib/mongoose';
import type { UpdateSettingsDto } from '../dto/update-settings.dto';
import { recordAudit } from './audit';
import { withTransaction } from './transaction';
import { OrganizationModel, type Organization } from '../models/organization';
import { RestaurantSettingsModel, type RestaurantSettings } from '../models/restaurant-settings';

export interface SettingsView {
  organization: { id: string; name: string; contactEmail: string | null; phone: string | null; address: string | null };
  settings: Record<string, unknown>;
}

const ORG_FIELDS = ['name', 'contactEmail', 'phone', 'address'] as const;
const SETTINGS_FIELDS = [
  'timezone',
  'currency',
  'currencyDecimals',
  'openingHours',
  'serviceModes',
  'deliveryFee',
  'pendingOrderTimeoutMinutes',
] as const;

/**
 * Parametres du restaurant actif (PAT-04). Port fidele de
 * backend/src/settings/settings.service.ts.
 */

/** Coequipiers (menu, commandes) : lisez la devise, les horaires ou les frais ici. */
export async function getForOrganization(organizationId: string): Promise<RestaurantSettings> {
  const settings = await RestaurantSettingsModel.findById(organizationId);
  if (!settings) throw Errors.notFound('Paramètres du restaurant introuvables.');
  return settings;
}

export async function getSettings(auth: OrganizationAuthContext): Promise<SettingsView> {
  assertRestaurant(auth);
  const org = await OrganizationModel.findById(auth.organizationId);
  if (!org) throw Errors.notFound('Paramètres du restaurant introuvables.');
  // .toObject() : `view()` etale l'objet — sans lui, les champs du schema sont
  // des acces directs (getters) et le spread n'exposerait que $__/ _doc internes.
  const settings = await getForOrganization(auth.organizationId);
  return view(org.toObject(), plain(settings));
}

export async function updateSettings(
  auth: OrganizationAuthContext,
  dto: UpdateSettingsDto,
  req: NextRequest,
): Promise<SettingsView> {
  assertRestaurant(auth);
  assertCoherent(dto);
  return withTransaction(async (session) => {
    const org = await OrganizationModel.findById(auth.organizationId).session(session);
    if (!org) throw Errors.notFound('Paramètres du restaurant introuvables.');
    const settings = await RestaurantSettingsModel.findById(auth.organizationId).session(session);
    if (!settings) throw Errors.notFound('Paramètres du restaurant introuvables.');

    const changes: Record<string, { before: unknown; after: unknown }> = {};
    const days = [...dto.openingHours].sort((a, b) => a.day - b.day);
    const next = { ...dto, openingHours: days, deliveryFee: Number(dto.deliveryFee).toFixed(3) };

    const orgPatch: Record<string, unknown> = {};
    for (const key of ORG_FIELDS) {
      const value = (next as unknown as Record<string, unknown>)[key] ?? null;
      if (value !== (org as unknown as Record<string, unknown>)[key]) {
        changes[key] = { before: (org as unknown as Record<string, unknown>)[key], after: value };
        orgPatch[key] = value;
      }
    }
    const settingsPatch: Record<string, unknown> = {};
    for (const key of SETTINGS_FIELDS) {
      const before = (settings as unknown as Record<string, unknown>)[key];
      const after = (next as unknown as Record<string, unknown>)[key];
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        changes[key] = { before, after };
        settingsPatch[key] = after;
      }
    }
    if (Object.keys(changes).length > 0) {
      // Deux documents ecrits dans la meme transaction : les deux reussissent
      // ou echouent ensemble (l'ecriture ne peut pas etre coupee en deux).
      if (Object.keys(orgPatch).length > 0) {
        await OrganizationModel.updateOne({ _id: org._id }, { $set: orgPatch }, { session });
      }
      await RestaurantSettingsModel.updateOne({ _id: settings._id }, { $set: settingsPatch }, { session });
      await recordAudit(
        {
          auth,
          organizationId: auth.organizationId,
          action: AuditAction.SETTINGS_UPDATED,
          target: { type: 'ORGANIZATION', id: org._id, label: org.name },
          details: changes,
          ip: clientIp(req),
        },
        session,
      );
    }
    // .toObject() obligatoire : le spread d'un document Mongoose expose $__/_doc.
    return view(
      { ...org.toObject(), ...orgPatch } as unknown as Organization,
      { ...settings.toObject(), ...settingsPatch } as unknown as RestaurantSettings,
    );
  });
}

/** Regles qui portent sur plusieurs champs a la fois (impossibles a exprimer champ par champ). */
function assertCoherent(dto: UpdateSettingsDto) {
  const fields: Record<string, string> = {};
  const days = new Set(dto.openingHours.map((d) => d.day));
  if (days.size !== 7) fields.openingHours = 'Chaque jour de la semaine doit apparaître une seule fois.';
  dto.openingHours.forEach((d) => {
    if (!d.closed && d.open >= d.close) {
      fields[`openingHours.${d.day}`] = "L'heure de fermeture doit être après l'heure d'ouverture.";
    }
  });
  const { onSite, takeaway, delivery } = dto.serviceModes;
  if (!onSite && !takeaway && !delivery) fields.serviceModes = 'Activez au moins un mode de service.';
  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', fields);
  }
}

function assertRestaurant(auth: OrganizationAuthContext) {
  if (auth.organizationType !== OrganizationType.RESTAURANT) {
    throw Errors.forbidden('Ces paramètres concernent uniquement les restaurants.');
  }
}

function view(org: Organization, settings: RestaurantSettings): SettingsView {
  // Aucun champ de relation n'existe en MongoDB : on expose tel quel + organizationId.
  const rest = settings as unknown as Record<string, unknown>;
  const o = org as unknown as Record<string, string | null>;
  return {
    organization: { id: org._id, name: org.name, contactEmail: o.contactEmail ?? null, phone: o.phone ?? null, address: o.address ?? null },
    settings: { ...rest, organizationId: settings.organizationId ?? settings._id },
  };
}
