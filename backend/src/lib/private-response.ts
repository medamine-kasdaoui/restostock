import { NextResponse } from 'next/server';

/** Reponse sans cache ni referent : pour les pages et API portant des liens secrets (jetons). */
export const PRIVATE_HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } as const;

export function privateJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: PRIVATE_HEADERS });
}
