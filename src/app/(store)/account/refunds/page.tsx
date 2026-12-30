import type { Metadata } from 'next';
import { RefundRequest } from '@/components/refund-request';
import { formatAmount, formatDate, orderStatusText } from '@/lib/format';
import { requireUser } from '@/lib/session';
import type { Order } from '@/lib/types';

export const metadata: Metadata = { title: 'Refunds', robots: { index: false } };

export default async function RefundsPage() {
  const { db, userId } = await requireUser('/account/refunds');
  const { data, error } = await db.from('orders')
    .select('id,number,customer_name,email,status,payment_status,payment_method,payment_amount,currency,created_at')
    .eq('user_id', userId).order('created_at', { ascending: false });
  if (error) throw new Error(`Supabase: ${error.message}`);
  const orders = data as Pick<Order, 'id' | 'number' | 'customer_name' | 'email' | 'status' | 'payment_status' | 'payment_method' | 'payment_amount' | 'currency' | 'created_at'>[];
  const eligible = orders.filter((order) => ['paid', 'refunded'].includes(order.payment_status) && ['delivered', 'cancelled'].includes(order.status));

  return (
    <>
      <h1 className="display text-4xl">Refunds</h1>
      <p className="mt-3 max-w-2xl text-smoke">Choose an eligible order to ask our team to review a refund. Refund requests are reviewed by our team; submitting a request does not send money automatically.</p>
      {eligible.length ? (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {eligible.map((order) => (
            <li key={order.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
              <div>
                <p className="font-semibold">{order.number}</p>
                <p className="mt-1 text-sm text-smoke">{formatDate(order.created_at)} · {orderStatusText(order)}</p>
                <p className="mt-1 tabular-nums">{formatAmount(order.payment_amount, order.currency)}</p>
              </div>
              {order.payment_status === 'refunded'
                ? <span className="text-sm font-medium">Refund recorded</span>
                : <RefundRequest orderId={order.id} orderNumber={order.number} />}
            </li>
          ))}
        </ul>
      ) : <p className="mt-6 text-smoke">You have no paid delivered or cancelled orders that can be submitted for refund review.</p>}
    </>
  );
}
