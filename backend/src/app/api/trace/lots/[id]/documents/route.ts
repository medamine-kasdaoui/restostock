import {api} from '@/lib/api';
import {NextResponse,type NextRequest} from 'next/server';
import {assertUuid,requireOrganization} from '@/lib/guards';
import {addStepDocument} from '@/services/trace';

/** POST /api/trace/lots/:id/documents (multipart : step + document) — bon de livraison ou PV de reception. */
export const POST=api(async(req:NextRequest,ctx:{params:Promise<{id:string}>})=>{
  const auth=await requireOrganization(req);
  return NextResponse.json(await addStepDocument(auth,assertUuid((await ctx.params).id),await req.formData()),{status:201});
});
