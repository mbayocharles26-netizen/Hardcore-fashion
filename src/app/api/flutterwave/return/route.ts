import { NextResponse } from 'next/server';
import { adminClient } from '@/lib/supabase/server';
import { confirmPayment } from '@/lib/flutterwave';
import { orderUrl } from '@/lib/email';
import { siteUrl } from '@/lib/request';

/** Flutterwave sends the shopper back here after paying or cancelling. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const { data: order } = await adminClient().from('orders').select('number,access_token')
    .eq('payment_ref', q.get('tx_ref') ?? '').maybeSingle();
  try {
    await confirmPayment(q.get('transaction_id') ?? '');
  } catch (e) {
    console.error(e); // The webhook, or reopening this link, confirms it later.
  }
  return NextResponse.redirect(order ? orderUrl(order) : `${siteUrl()}/track`);
}
