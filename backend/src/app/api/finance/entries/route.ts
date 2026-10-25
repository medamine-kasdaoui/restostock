import {api} from '@/lib/api';import {NextResponse} from 'next/server';import {requireOrganization} from '@/lib/guards';import {createEntry} from '@/services/finance';
export const POST=api(async req=>NextResponse.json(await createEntry(await requireOrganization(req),await req.json()),{status:201}));
