import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { AuditQueryDto } from '@/dto/audit-query.dto';
import { listAudit } from '@/services/audit';

/**
 * GET /api/audit — historique des actions (patron : sa propre organisation ;
 * admin technique : les actions des admins). Pagine et filtrable.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requirePermissionAuth(req, Permission.AUDIT_READ);
  const query = await validateDto(AuditQueryDto, queryToObject(req));
  return NextResponse.json(await listAudit(auth, query), { status: 200 });
});
