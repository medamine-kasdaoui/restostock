import {api} from '@/lib/api';
import {NextResponse,type NextRequest} from 'next/server';
import {assertUuid,requireOrganization} from '@/lib/guards';
import {syncLot} from '@/services/trace';

/** POST /api/trace/lots/:id/sync { txHash? } — relit la blockchain et met MongoDB a jour. */
export const POST=api(async(req:NextRequest,ctx:{params:Promise<{id:string}>})=>{
  const auth=await requireOrganization(req);
  const body=(await req.json().catch(()=>({}))) as Record<string,unknown>;
  return NextResponse.json(await syncLot(auth,assertUuid((await ctx.params).id),body));
});
