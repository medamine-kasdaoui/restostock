import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { leaveQueueByToken, trackQueueEntry } from '@/services/queue';

/** GET /api/public/queue/track/:token — consultation privée autorisée par jeton aléatoire uniquement. */
export const GET = apiPublic(async (_req: NextRequest, ctx: { params: Promise<{ token: string }> }) => {
  const { token } = await ctx.params;
  return NextResponse.json(await trackQueueEntry(token));
});

/** DELETE /api/public/queue/track/:token — retrait volontaire du client. */
export const DELETE = apiPublic(async (_req: NextRequest, ctx: { params: Promise<{ token: string }> }) => {
  const { token } = await ctx.params;
  return NextResponse.json(await leaveQueueByToken(token));
});
