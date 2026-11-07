import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireClient } from '@/lib/guards';
import { ORDER_STATUS_LABELS } from '@/lib/order-state';
import { OrderModel, type Order } from '@/models/order';
import { paymentView, readTransactionForCustomer } from '@/services/payments';

type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/client/payments/:id — etat d'un paiement pour SON client.
 * Le serveur relit la verite cote passerelle si le webhook n'est pas encore
 * arrive : le navigateur n'affiche jamais un succes qu'il a declare lui-meme.
 */
export const GET = api(async (req: NextRequest, ctx: Context) => {
  const auth = await requireClient(req);
  const { id } = await ctx.params;
  const transaction = await readTransactionForCustomer(auth.userId, id);
  const order = await OrderModel.findOne({ _id: transaction.orderId, customerId: auth.userId }).lean<Order>();

  return NextResponse.json({
    payment: paymentView(transaction),
    order: order
      ? {
          id: order._id,
          dailyNumber: order.dailyNumber,
          status: order.status,
          statusLabel: ORDER_STATUS_LABELS[order.status],
          paymentStatus: order.paymentStatus,
          total: order.total,
          currency: order.currency,
          createdAt: order.createdAt,
        }
      : null,
  });
});
