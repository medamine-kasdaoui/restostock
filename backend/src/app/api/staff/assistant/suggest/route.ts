import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { SuggestPlanningDto } from '@/dto/staff.dto';
import { suggestWeek } from '@/services/staff-insights';

/** POST /api/staff/assistant/suggest — propose un planning de semaine, sans rien enregistrer (STAFF_MANAGE). */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  const dto = await validateDto(SuggestPlanningDto, await req.json());
  return NextResponse.json(await suggestWeek(auth, dto), { status: 200 });
});
