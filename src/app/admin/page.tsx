import type { Metadata } from 'next';
import Link from 'next/link';
import { LiveOrders, OrderCard } from '@/components/admin/orders';
import { ORDER_FIELDS } from '@/lib/orders';
import { requireStaff } from '@/lib/session';
import type { Order } from '@/lib/types';

export const metadata: Metadata = { title: 'Orders' };

const VIEWS = { todo: 'To do', shipped: 'On the way', done: 'Finished', unpaid: 'Unpaid' } as const;
type View = keyof typeof VIEWS;

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { db } = await requireStaff();
  const asked = (await searchParams).view;
  const view: View = asked && asked in VIEWS ? (asked as View) : 'todo';
  let q = db.from('orders').select(ORDER_FIELDS).order('created_at', { ascending: view === 'todo' }).limit(100);
  if (view === 'todo') q = q.or('status.eq.processing,and(status.eq.pending,payment_status.eq.review),and(status.eq.cancelled,payment_status.eq.paid)');
  if (view === 'shipped') q = q.eq('status', 'shipped');
  if (view === 'done') q = q.or('status.eq.delivered,status.eq.cancelled');
  if (view === 'unpaid') q = q.eq('status', 'pending').eq('payment_status', 'awaiting');
  const [{ data, error }, { data: low }] = await Promise.all([
    q, db.from('product_variants').select('id,product:products!inner(is_active)').lte('stock', 2).eq('products.is_active', true),
  ]);
  if (error) throw new Error(`Supabase: ${error.message}`);
  const orders = data as Order[];

  const proofs = orders.flatMap((o) => (o.proof_path ? [o.proof_path] : []));
  const { data: signed } = proofs.length ? await db.storage.from('payment-proofs').createSignedUrls(proofs, 3600) : { data: [] };
  const proofUrl = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  return (
    <>
      <LiveOrders />
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-3xl font-bold">Orders</h1>
        {!!low?.length && <Link href="/admin/products" className="link text-sm">{low.length} {low.length === 1 ? 'option is' : 'options are'} low or out of stock</Link>}
      </div>
      <nav aria-label="Order views" className="mt-5 flex gap-6 border-b border-line">
        {Object.entries(VIEWS).map(([k, name]) => <Link key={k} href={k === 'todo' ? '/admin' : `/admin?view=${k}`} aria-current={k === view ? 'page' : undefined} className="border-b-2 border-transparent py-3 font-medium text-smoke aria-[current]:border-ink aria-[current]:text-ink">{name}</Link>)}
      </nav>
      {orders.length ? <ul className="mt-6 space-y-4">{orders.map((o) => <li key={o.id}><OrderCard order={o} proofUrl={o.proof_path ? proofUrl.get(o.proof_path) ?? undefined : undefined} /></li>)}</ul>
        : <p className="mt-8 text-lg">{view === 'todo' ? 'All caught up. New orders appear here by themselves.' : 'Nothing here.'}</p>}
    </>
  );
}
