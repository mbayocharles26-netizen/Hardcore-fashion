import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { PayAgain, RefreshOnReturn } from '@/components/order-actions';
import { formatAmount, formatDate, mediaUrl, orderStatusText, variantLabel } from '@/lib/format';
import { getOrder } from '@/lib/orders';

export const metadata: Metadata = { title: 'Your order', robots: { index: false }, referrer: 'no-referrer' };

type Props = { params: Promise<{ number: string }>; searchParams: Promise<{ key?: string | string[] }> };

export default async function OrderPage({ params, searchParams }: Props) {
  const { number } = await params;
  const { key } = await searchParams;
  const order = await getOrder(number, key);
  if (!order) return (
    <div className="wrap pt-14"><h1 className="display text-4xl">We can&apos;t open that order</h1>
      <p className="mt-4 text-lg">Look it up with your order number and email instead.</p><Link href="/track" className="btn mt-6">Track an order</Link></div>
  );
  const steps = ['Order placed', 'Payment confirmed', 'On its way', 'Delivered'];
  const done = { pending: 1, processing: 2, shipped: 3, delivered: 4, cancelled: 0 }[order.status];
  const unpaid = order.status === 'pending' && order.payment_status === 'awaiting';
  const message = order.payment_status === 'refunded' ? 'Your payment has been refunded.'
    : order.status === 'cancelled' ? (order.payment_status === 'paid' ? 'This order was cancelled but we received your payment. We will contact you about a refund.' : 'This order was cancelled. Nothing will be sent.')
    : unpaid ? 'Your payment is not finished yet. We hold your items for two hours.'
    : order.payment_status === 'review' ? "We're checking your Mobile Money payment. We'll email you when it's confirmed."
    : order.status === 'processing' ? "Payment received. We're getting your order ready."
    : order.status === 'shipped' ? 'Your order has left our store.' : 'Your order was delivered. Enjoy it.';

  return (
    <div className="wrap max-w-5xl pt-10 lg:pt-14">
      <RefreshOnReturn />
      <p className="text-smoke">Order {order.number}, {formatDate(order.created_at)}</p>
      <h1 className="display mt-2 text-4xl lg:text-5xl">{orderStatusText(order)}</h1>
      <p className="mt-4 text-lg">{message}</p>
      {order.tracking_note && <p className="notice mt-4 max-w-xl">{order.tracking_note}</p>}
      {unpaid && order.payment_method === 'flutterwave' && <PayAgain number={order.number} orderKey={order.access_token} />}
      {done > 0 && (
        <ol className="mt-10 grid gap-3 sm:grid-cols-4">
          {steps.map((s, i) => <li key={s} className={`border-t-4 pt-2 font-medium ${i < done ? 'border-ink' : 'border-line text-smoke'}`}>{s}{i < done && <span className="sr-only"> (done)</span>}</li>)}
        </ol>
      )}
      <div className="mt-12 grid gap-12 md:grid-cols-[1.6fr_1fr]">
        <section>
          <h2 className="text-xl font-bold">Items</h2>
          <ul className="mt-2 divide-y divide-line">
            {order.items.map((i) => (
              <li key={i.id} className="flex gap-4 py-4">
                <div className="relative h-24 w-[4.8rem] shrink-0 bg-mist">{i.image_path && <Image src={mediaUrl(i.image_path)} alt="" fill sizes="80px" className="object-cover" />}</div>
                <div className="flex-1"><p className="font-semibold">{i.product_name}</p><p className="text-sm text-smoke">{[variantLabel(i), `Qty ${i.quantity}`].filter(Boolean).join(', ')}</p></div>
                <p className="tabular-nums">{formatAmount(i.unit_price * i.quantity, 'RWF')}</p>
              </li>
            ))}
          </ul>
          <dl className="space-y-1.5 border-t border-steel pt-4 tabular-nums">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatAmount(order.subtotal, 'RWF')}</dd></div>
            <div className="flex justify-between"><dt>Delivery</dt><dd>{order.country !== 'Rwanda' ? 'Arranged separately' : order.shipping ? formatAmount(order.shipping, 'RWF') : 'Free'}</dd></div>
            <div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd>{formatAmount(order.total, 'RWF')}</dd></div>
            {order.currency !== 'RWF' && <div className="flex justify-between text-smoke"><dt>Charged in {order.currency}</dt><dd>{formatAmount(order.payment_amount, order.currency)}</dd></div>}
          </dl>
        </section>
        <section>
          <h2 className="text-xl font-bold">Delivery to</h2>
          <address className="mt-4 whitespace-pre-line break-words not-italic leading-relaxed">{[order.customer_name, order.address, `${order.city}, ${order.country}`, order.phone, order.email].join('\n')}</address>
          <a className="btn-line mt-6" href={`https://wa.me/250793465439?text=${encodeURIComponent(`Hi, I have a question about order ${order.number}`)}`} target="_blank" rel="noopener noreferrer">Get help on WhatsApp</a>
        </section>
      </div>
    </div>
  );
}
