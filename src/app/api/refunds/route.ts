import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/session';
import { fail, isSameOrigin, withinLimit } from '@/lib/request';
import { adminClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail('Request blocked.', 403);
  if (!(await withinLimit('refund-request', 5, 3600))) return fail('Too many requests. Please contact us by email.', 429);
  const body = await request.json().catch(() => null);
  const orderId = Number(body?.orderId);
  if (!Number.isSafeInteger(orderId) || orderId < 1) return fail('Choose a valid order.');

  const { db, userId, email } = await requireUser('/account/refunds');
  const { data: order, error } = await db.from('orders')
    .select('number,customer_name,email,phone,status,payment_status,payment_method')
    .eq('id', orderId).eq('user_id', userId).maybeSingle();
  if (error) {
    console.error('refund request order lookup:', error.message);
    return fail('We could not find that order.', 404);
  }
  if (!order || order.payment_status !== 'paid' || !['delivered', 'cancelled'].includes(order.status)) {
    return fail('Refund requests are available for paid delivered or cancelled orders only.');
  }

  const { error: insertError } = await adminClient().from('messages').insert({
    name: order.customer_name,
    email: order.email || email,
    body: [
      `Refund request for order ${order.number}. Please review this paid ${order.status} order and contact the customer.`,
      `Payment method: ${order.payment_method === 'momo' ? 'MTN Mobile Money' : 'Flutterwave'}`,
      `Payment phone: ${order.phone || 'Not provided'}`,
    ].join('\n'),
  });
  if (insertError) {
    console.error('refund request insert:', insertError.message);
    return fail('Your request was not sent. Please try again.', 503);
  }
  return NextResponse.json({ ok: true });
}
