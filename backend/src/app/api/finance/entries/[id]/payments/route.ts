import {api} from '@/lib/api';import {NextResponse} from 'next/server';import {requireOrganization,assertUuid} from '@/lib/guards';import {payEntry} from '@/services/finance';
export const POST=api(async(req,ctx)=>NextResponse.json(await payEntry(await requireOrganization(req),assertUuid((await ctx.params).id),await req.json())));
