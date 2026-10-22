import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { track } from '@/services/orders';

/** GET /api/public/orders/:token — suivi prive de la commande (lien secret, ACC-03). */
export const GET = apiPublic(async (_req: NextRequest, ctx: { params: Promise<{ token: string }> }) => {
  const { token } = await ctx.params;
  return NextResponse.json(await track(token), { status: 200 });
});
