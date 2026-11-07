import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { registerPushToken, unregisterPushToken } from '@/services/push';

/** POST /api/push/tokens — enregistre le jeton FCM de cet appareil pour mes notifications (STAFF_SELF). */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  const body = (await req.json().catch(() => ({}))) as { token?: unknown; platform?: unknown };
  return NextResponse.json(await registerPushToken(auth, body.token, req, body.platform), { status: 200 });
});

/** DELETE /api/push/tokens — retire le jeton de cet appareil (STAFF_SELF). */
export const DELETE = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  const body = (await req.json().catch(() => ({}))) as { token?: unknown };
  return NextResponse.json(await unregisterPushToken(auth, body.token), { status: 200 });
});
