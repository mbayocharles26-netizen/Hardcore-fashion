import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { confirmPayment } from '@/lib/flutterwave';
import { fail } from '@/lib/request';

const digest = (s: string) => createHash('sha256').update(s).digest();

export async function POST(request: Request) {
  const secret = process.env.FLUTTERWAVE_WEBHOOK_SECRET?.trim();
  const received = request.headers.get('verif-hash');
  if (!secret || !received || !timingSafeEqual(digest(secret), digest(received))) return fail('Invalid signature.', 401);
  const body = await request.json().catch(() => null);
  const id = body?.data?.id;
  if (!id) return NextResponse.json({ ok: true });
  try {
    await confirmPayment(String(id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    // A payment that doesn't match will never match; anything else is worth a retry.
    const permanent = e instanceof Error && /PAYMENT_MISMATCH|ORDER_NOT_FOUND/.test(e.message);
    return permanent ? NextResponse.json({ ok: false }) : fail('Try again.', 503);
  }
}
