import {api} from '@/lib/api';
import {NextResponse} from 'next/server';
import {requireOrganization} from '@/lib/guards';
import {explainFinanceHealth,financeHealth} from '@/services/finance-health';

export const GET=api(async req=>NextResponse.json(await financeHealth(await requireOrganization(req),req.nextUrl.searchParams.get('exemple')==='1')));
export const POST=api(async req=>{
  const body=(await req.json().catch(()=>null)) as {exemple?:boolean}|null;
  return NextResponse.json(await explainFinanceHealth(await requireOrganization(req),body?.exemple===true));
});
