import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { listRegistrations } from '@/services/onboarding';

/** GET /api/registrations — demandes d'inscription (super administrateur), avec compteur des demandes en attente. */
export const GET = api(async (req: NextRequest) => {
  await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  return NextResponse.json(await listRegistrations());
});
