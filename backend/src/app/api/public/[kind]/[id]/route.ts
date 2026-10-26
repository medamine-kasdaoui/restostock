import type { NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { handleDishAssetRequest } from '@/services/production-api';

type Context = { params: Promise<{ kind: string; id: string }> };

export const GET = apiPublic(async (req: NextRequest, ctx: Context) => {
  const { kind, id } = await ctx.params;
  return handleDishAssetRequest(req, ['public', kind, id]) as never;
});
