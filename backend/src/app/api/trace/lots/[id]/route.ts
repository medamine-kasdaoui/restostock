import {api} from '@/lib/api';
import {NextResponse,type NextRequest} from 'next/server';
import {assertUuid,requireOrganization} from '@/lib/guards';
import {getLot} from '@/services/trace';

export const GET=api(async(req:NextRequest,ctx:{params:Promise<{id:string}>})=>NextResponse.json(await getLot(await requireOrganization(req),assertUuid((await ctx.params).id))));
