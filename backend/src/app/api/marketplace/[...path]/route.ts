import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { requireOrganization, requirePermission } from '@/lib/guards';
import { recordAudit } from '@/services/audit';
import { handleMarketplaceApi } from '@/services/marketplace-api';
import { productionPurchaseStock } from '@/services/production-stock.adapter';

type Context = { params: Promise<{ path: string[] }> };

const run = (req: NextRequest, ctx: Context) => api(async (innerReq) => dispatch(innerReq, ctx))(req, { params: Promise.resolve({}) });
export const GET = run;
export const POST = run;
export const PATCH = run;

async function dispatch(req: NextRequest, ctx: Context) {
  const { path } = await ctx.params;
  const current = await requireOrganization(req);
  const auth = { ...current, organization: { type: current.organizationType, name: current.organizationName } };
  const deps = {
    json: (body: unknown, status = 200) => NextResponse.json(body, { status }),
    body: (request: Request) => request.json(),
    fail: (status: number, code: string, message: string, fields?: Record<string, string>): never => {
      throw new AppError(status, code, message, fields);
    },
    allowed: (who: typeof auth, permission: string) => requirePermission(who, permission as never),
    organization: (who: typeof auth) => {
      if (!who.organizationId) throw new AppError(403, 'FORBIDDEN', 'Choisissez une organisation active.');
      return who.organizationId;
    },
    audit: (who: typeof auth, action: string, target?: { type: string; id?: string | null; label?: string }, details?: unknown) =>
      recordAudit({ auth: who, organizationId: who.organizationId, action, target, details: details as Record<string, unknown> | undefined }),
    stockPort: productionPurchaseStock,
  };
  return handleMarketplaceApi(req, ['marketplace', ...path], auth, deps);
}
