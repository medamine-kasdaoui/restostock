import {api} from '@/lib/api';
import {NextResponse} from 'next/server';
import {requireOrganization} from '@/lib/guards';
import {createLot,listLots} from '@/services/trace';

export const GET=api(async req=>NextResponse.json(await listLots(await requireOrganization(req))));
/** POST /api/trace/lots (multipart) — brouillon du lot et de ses documents, avant la transaction MetaMask. */
export const POST=api(async req=>{
  const auth=await requireOrganization(req);
  return NextResponse.json(await createLot(auth,await req.formData()),{status:201});
});
