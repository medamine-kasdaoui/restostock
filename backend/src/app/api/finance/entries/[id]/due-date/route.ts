import {api} from '@/lib/api';
import {NextResponse,type NextRequest} from 'next/server';
import {assertUuid,requireOrganization} from '@/lib/guards';
import {setDueDate} from '@/services/finance-calendar';

/** PATCH /api/finance/entries/:id/due-date { dueDate: "YYYY-MM-DD" | null } */
export const PATCH=api(async(req:NextRequest,ctx:{params:Promise<{id:string}>})=>{
  const auth=await requireOrganization(req);
  return NextResponse.json(await setDueDate(auth,assertUuid((await ctx.params).id),(await req.json().catch(()=>({}))) as Record<string,unknown>));
});
