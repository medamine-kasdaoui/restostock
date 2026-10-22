import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { UpdateSettingsDto } from '@/dto/update-settings.dto';
import { getSettings, updateSettings } from '@/services/settings';

/**
 * GET /api/settings — parametres du restaurant actif (SETTINGS_READ).
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.SETTINGS_READ);
  return NextResponse.json(await getSettings(auth), { status: 200 });
});

/**
 * PUT /api/settings — remplacement complet des parametres (SETTINGS_UPDATE).
 */
export const PUT = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.SETTINGS_UPDATE);
  const dto = await validateDto(UpdateSettingsDto, await req.json());
  return NextResponse.json(await updateSettings(auth, dto, req), { status: 200 });
});
