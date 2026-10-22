import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { publicMenu } from '@/services/orders';

/** GET /api/public/menus/:slug — menu du restaurant pour le client sans compte. */
export const GET = apiPublic(async (_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  return NextResponse.json(await publicMenu(slug), { status: 200 });
});
