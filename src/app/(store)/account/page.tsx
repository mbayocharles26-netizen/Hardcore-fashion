import Image from 'next/image';
import Link from 'next/link';
import { formatAmount, formatDate, mediaUrl, orderStatusText } from '@/lib/format';
import { ORDER_FIELDS } from '@/lib/orders';
import { requireUser } from '@/lib/session';
import { adminClient } from '@/lib/supabase/server';
import type { Order } from '@/lib/types';

export default async function Orders() {
  const { db, userId, email } = await requireUser('/account');
  const service = adminClient();
  const [{ data: owned, error: ownedError }, { data: byEmail, error: emailError }, { data: staff }] = await Promise.all([
    service.from('orders').select(ORDER_FIELDS).eq('user_id', userId).order('created_at', { ascending: false }),
    email
      ? service.from('orders').select(ORDER_FIELDS).eq('email', email.toLowerCase()).order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    db.from('staff').select('user_id').maybeSingle(),
  ]);
  if (ownedError || emailError) throw new Error(`Supabase: ${ownedError?.message ?? emailError?.message}`);
  const orders = [...new Map([...(owned ?? []), ...(byEmail ?? [])].map((order) => [order.id, order])).values()]
    .sort((a, b) => b.created_at.localeCompare(a.created_at)) as Order[];
  const spentRwf = orders.reduce((total, order) => total + (order.payment_status === 'paid' ? Number(order.total) : 0), 0);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="display text-4xl">Your orders</h1>
        <Link href="/account/refunds" className="btn-line">Refunds &amp; refund requests</Link>
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="border border-line p-4">
          <dt className="text-sm text-smoke">Orders</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{orders.length}</dd>
        </div>
        <div className="border border-line p-4">
          <dt className="text-sm text-smoke">Spent (RWF)</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{formatAmount(spentRwf, 'RWF')}</dd>
        </div>
      </dl>
      {staff && <p className="mt-3"><Link href="/admin" className="link font-medium">Manage the store</Link></p>}
      {orders.length === 0 ? <div className="mt-6"><p className="text-lg">You haven&apos;t ordered anything yet.</p><Link href="/shop" className="btn mt-6">Shop everything</Link></div> : (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/order/${o.number}`} className="group flex flex-wrap items-center gap-x-6 gap-y-3 py-5">
                <div className="flex gap-1.5">{o.items.slice(0, 3).map((i) => <div key={i.id} className="relative h-20 w-16 bg-mist">{i.image_path && <Image src={mediaUrl(i.image_path)} alt="" fill sizes="64px" className="object-cover" />}</div>)}</div>
                <div className="flex-1"><p className="font-semibold group-hover:underline">{orderStatusText(o)}</p><p className="text-sm text-smoke">{o.number}, {formatDate(o.created_at)}</p></div>
                <p className="tabular-nums">{formatAmount(o.payment_amount, o.currency)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
