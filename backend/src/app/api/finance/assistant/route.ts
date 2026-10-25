import {api} from '@/lib/api';
import {NextResponse} from 'next/server';
import {requireOrgPermission} from '@/lib/guards';
import {Permission} from '@/lib/permissions';
import {financeAssistant} from '@/services/finance';

export const POST=api(async req=>{
  const auth=await requireOrgPermission(req,Permission.ANALYTICS_VIEW);
  const body=(await req.json().catch(()=>null)) as {days?:number;question?:string}|null;
  return NextResponse.json(await financeAssistant(auth,Number(body?.days??30),typeof body?.question==='string'?body.question:''));
});
