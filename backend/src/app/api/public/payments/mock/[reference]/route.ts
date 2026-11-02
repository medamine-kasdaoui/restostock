import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { loadEnv } from '@/lib/env';
import { AppError, Errors } from '@/lib/errors';
import { confirmPaymentByReference, signMockWebhook, verifyWebhookParams } from '@/services/payments';

type Context = { params: Promise<{ reference: string }> };

/**
 * POST /api/public/payments/mock/:reference — guichet de TEST (PAYMENT_PROVIDER=mock).
 * Il imite la passerelle : il fabrique la signature HMAC puis la fait VERIFIER par
 * la meme fonction que le webhook reel. Aucun raccourci, aucun paiement simule en
 * production : la route n'existe pas quand le provider n'est pas 'mock'.
 */
export const POST = apiPublic(async (req: NextRequest, ctx: Context) => {
  const env = loadEnv();
  if (env.payment.provider !== 'mock') throw Errors.notFound('Paiement introuvable.');
  const { reference } = await ctx.params;
  if (!/^MOCK-[0-9a-f-]{36}$/i.test(reference)) throw new AppError(400, 'INVALID_PAYMENT_REFERENCE', 'Référence de paiement invalide.');

  const body = (await req.json().catch(() => null)) as { outcome?: string } | null;
  const status = body?.outcome === 'failed' ? 'failed' : 'success';

  // meme chemin que la passerelle : signature -> verification -> confirmation.
  const params = new URLSearchParams({ payment_ref: reference, status, signature: signMockWebhook(reference, status as 'success' | 'failed') });
  const { providerReference, outcome } = await verifyWebhookParams(params);
  if (outcome === 'PENDING') return NextResponse.json({ status: null, already: false });
  const result = await confirmPaymentByReference(providerReference, outcome);

  return NextResponse.json({ status: result.transaction?.status ?? null, already: result.already });
});
