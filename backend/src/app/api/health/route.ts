import { NextResponse } from 'next/server';
import { api } from '@/lib/api';

/**
 * GET /api/health — sonde de sante. Sert l'app mobile et le monitoring a
 * verifier que l'API repond sans exiger de session.
 */
export const GET = api(async () => NextResponse.json({ status: 'ok' }, { status: 200 }));
