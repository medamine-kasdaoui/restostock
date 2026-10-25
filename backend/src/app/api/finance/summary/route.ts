import {api} from '@/lib/api';import {NextResponse} from 'next/server';import {requireOrganization} from '@/lib/guards';import {financeSummary} from '@/services/finance';
export const GET=api(async req=>NextResponse.json(await financeSummary(await requireOrganization(req),Number(req.nextUrl.searchParams.get('days')??30))));
