import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { listRegistrationMails } from '@/services/onboarding';

/** GET /api/registration-mails — suivi des e-mails d'inscription (statut seulement). */
export const GET = api(async (req: NextRequest) => {
  await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  return NextResponse.json(await listRegistrationMails());
});
