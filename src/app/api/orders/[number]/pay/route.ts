import { NextResponse } from 'next/server';
import { createPaymentLink } from '@/lib/flutterwave';
import { getOrder } from '@/lib/orders';
import { fail, isSameOrigin, withinLimit } from '@/lib/request';

/** Lets a shopper go back to an unfinished card payment. */
export async function POST(request: Request, { params }: { params: Promise<{ number: string }> }) {
  if (!isSameOrigin(request)) return fail('Request blocked.', 403);
  if (!(await withinLimit('pay', 20, 3600))) return fail('Too many attempts. Please try again later.', 429);
  const body = await request.json().catch(() => null);
  const order = await getOrder((await params).number, body?.key);
  if (!order || order.payment_method !== 'flutterwave' || order.status !== 'pending' || order.payment_status !== 'awaiting')
    return fail('This order can no longer be paid.', 409);
  try {
    return NextResponse.json({ url: await createPaymentLink(order) });
  } catch (e) {
    console.error(e);
    return fail('Card payment is not available right now. Please try again.', 502);
  }
}
