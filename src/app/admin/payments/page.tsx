import type { Metadata } from 'next';
import { PaymentReviewCard } from '@/components/admin/payments';
import { LiveOrders } from '@/components/admin/orders';
import { ORDER_FIELDS } from '@/lib/orders';
import { requireStaff } from '@/lib/session';
import type { Order } from '@/lib/types';

export const metadata: Metadata = { title: 'Payments' };

export default async function PaymentsPage() {
  const { db } = await requireStaff();
  const { data, error } = await db.from('orders').select(ORDER_FIELDS).eq('payment_status', 'review').eq('status', 'pending').order('created_at').limit(200);
  if (error) throw new Error(`Supabase: ${error.message}`);
  const orders = data as Order[];
  const proofs = orders.flatMap((order) => order.proof_path ? [order.proof_path] : []);
  const { data: signed } = proofs.length ? await db.storage.from('payment-proofs').createSignedUrls(proofs, 3600) : { data: [] };
  const proofUrl = new Map((signed ?? []).map((item) => [item.path, item.signedUrl]));

  return <>
    <LiveOrders />
    <h1 className="text-3xl font-bold">Payments</h1>
    <p className="mt-2 text-smoke">Review customer payment screenshots and accept or reject each payment.</p>
    {orders.length ? <ul className="mt-6 space-y-4">{orders.map((order) => <li key={order.id}><PaymentReviewCard order={order} proofUrl={order.proof_path ? proofUrl.get(order.proof_path) ?? undefined : undefined} /></li>)}</ul>
      : <p className="mt-8 text-lg">No payments need review.</p>}
  </>;
}
