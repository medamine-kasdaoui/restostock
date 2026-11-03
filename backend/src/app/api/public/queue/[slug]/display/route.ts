import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { publicQueueDisplay } from '@/services/queue';

/** GET /api/public/queue/:slug/display — affichage d'entrée sans données personnelles. */
export const GET = apiPublic(async (_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  return NextResponse.json(await publicQueueDisplay(slug));
});
