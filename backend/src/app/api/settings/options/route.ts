import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { TIMEZONES, CURRENCIES } from '@/dto/update-settings.dto';

/**
 * GET /api/settings/options — listes de choix du formulaire, issues des memes
 * sources que la validation (SETTINGS_READ).
 */
export const GET = api(async (req: NextRequest) => {
  await requirePermissionAuth(req, Permission.SETTINGS_READ);
  return NextResponse.json({ timezones: TIMEZONES, currencies: CURRENCIES }, { status: 200 });
});
