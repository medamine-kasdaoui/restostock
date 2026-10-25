import {api} from '@/lib/api';import {NextResponse} from 'next/server';import {requireOrganization} from '@/lib/guards';import {financeInsights} from '@/services/finance';
export const GET=api(async req=>NextResponse.json(await financeInsights(await requireOrganization(req),Number(req.nextUrl.searchParams.get('days')??30))));
