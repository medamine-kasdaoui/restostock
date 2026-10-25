import { api } from '@/lib/api';
import { NextResponse } from 'next/server';
import { requireOrganization } from '@/lib/guards';
import { getTaxSettings, taxReport, updateTaxSettings } from '@/services/taxes';

export const GET = api(async req => NextResponse.json(await taxReport(await requireOrganization(req), Number(req.nextUrl.searchParams.get('days') ?? 30))));
export const PUT = api(async req => NextResponse.json(await updateTaxSettings(await requireOrganization(req), await req.json())));
export const OPTIONS = api(async req => NextResponse.json(await getTaxSettings(await requireOrganization(req))));
