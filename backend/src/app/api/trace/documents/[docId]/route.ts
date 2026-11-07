import {api} from '@/lib/api';
import {NextResponse,type NextRequest} from 'next/server';
import {assertUuid,requireOrganization} from '@/lib/guards';
import {downloadDocument} from '@/services/trace';

/** GET /api/trace/documents/:docId — fichier d'un lot, pour le fournisseur et le restaurant concernes. */
export const GET=api(async(req:NextRequest,ctx:{params:Promise<{docId:string}>})=>{
  const doc=await downloadDocument(await requireOrganization(req),assertUuid((await ctx.params).docId));
  return new NextResponse(new Uint8Array(doc.content),{headers:{
    'Content-Type':doc.mimeType,
    'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(doc.name)}`,
    'Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff',
  }});
});
