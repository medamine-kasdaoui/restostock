import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { confirmPaymentByReference, verifyWebhook } from '@/services/payments';

/**
 * POST|GET /api/public/payments/webhook — retour de la passerelle.
 * L'authenticite est verifiee COTE SERVEUR avant toute ecriture :
 *  - mock   : HMAC-SHA256 sur payment_ref:status (401 si la signature ne colle pas) ;
 *  - konnect: le statut est re-interroge aupres de l'API Konnect avec la cle secrete.
 * Un webhook rejoue est un no-op (idempotent). Le front n'est jamais cru sur parole.
 */
async function handle(req: NextRequest) {
  const { providerReference, outcome } = await verifyWebhook(req);
  if (outcome === 'PENDING') return NextResponse.json({ received: true, status: 'PENDING' });
  const result = await confirmPaymentByReference(providerReference, outcome);
  return NextResponse.json({ received: true, status: result.transaction?.status ?? null, already: result.already });
}

export const GET = apiPublic(handle);
export const POST = apiPublic(handle);
