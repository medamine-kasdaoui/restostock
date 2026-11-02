import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { loadAuth } from '@/lib/guards';
import { PaymentChoice } from '@/lib/order.enums';
import { validateDto } from '@/lib/validation';
import { CreatePublicOrderDto } from '@/dto/order.dto';
import { createPublicOrder } from '@/services/orders';
import { startOnlinePayment } from '@/services/payments';

/**
 * POST /api/public/menus/:slug/orders — commande (prix recalcules serveur,
 * cle d'idempotence). Si le visiteur est connecte (compte client de la table
 * users), la commande est rattachee a son compte (customerId).
 * Paiement en ligne : exige le compte client et renvoie payUrl (redirection
 * vers la passerelle). Le reglement en especes ne redirige rien.
 */
export const POST = apiPublic(async (req: NextRequest, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const dto = await validateDto(CreatePublicOrderDto, await req.json());

  // Session client facultative : sans elle la commande reste anonyme.
  const auth = await loadAuth(req);
  const client = auth && auth !== 'suspended' && auth.accountType === 'CLIENT' ? auth : null;

  if (dto.paymentChoice === PaymentChoice.ONLINE && !client) {
    throw new AppError(401, 'CLIENT_REQUIRED', 'Connectez-vous pour payer en ligne.');
  }

  const result = await createPublicOrder(slug, dto, req.headers.get('idempotency-key') ?? undefined, { customerId: client?.userId ?? null });

  // Paiement en ligne : lien de la passerelle apres creation de la commande.
  if (dto.paymentChoice === PaymentChoice.ONLINE) {
    const payment = await startOnlinePayment(result.order, {
      customerId: client!.userId,
      email: client!.email,
      firstName: client!.firstName,
      lastName: client!.lastName,
      phone: result.order.customerPhone ?? null,
    });
    return NextResponse.json({ ...result, payment }, { status: 201 });
  }

  // POST → 201, comme defineRoute du depot d'equipe ; `replayed: true` indique un rejeu de cle.
  return NextResponse.json(result, { status: 201 });
});
