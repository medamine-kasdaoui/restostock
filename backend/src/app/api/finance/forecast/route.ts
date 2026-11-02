import {api} from '@/lib/api';
import {NextResponse} from 'next/server';
import {requireOrganization} from '@/lib/guards';
import {explainCashForecast} from '@/services/finance-forecast';

export const POST=api(async req=>{
  const body=(await req.json().catch(()=>null)) as Record<string,unknown>|null;
  return NextResponse.json(await explainCashForecast(await requireOrganization(req),body??{}));
});
