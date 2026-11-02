import {api} from '@/lib/api';
import {NextResponse} from 'next/server';
import {requireOrganization} from '@/lib/guards';
import {explainTaxReport} from '@/services/finance-tax-ai';

export const POST=api(async req=>{
  const body=(await req.json().catch(()=>null)) as {days?:number}|null;
  return NextResponse.json(await explainTaxReport(await requireOrganization(req),Number(body?.days??30)));
});
