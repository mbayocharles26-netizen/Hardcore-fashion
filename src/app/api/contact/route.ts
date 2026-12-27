import { NextResponse } from 'next/server';
import { adminClient } from '@/lib/supabase/server';
import { fail, isEmail, isSameOrigin, text, withinLimit } from '@/lib/request';

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail('Request blocked.', 403);
  if (!(await withinLimit('contact', 5, 3600))) return fail('Too many messages. Please try again later or use WhatsApp.', 429);
  const body = await request.json().catch(() => null);
  const message = { name: text(body?.name, 200), email: text(body?.email, 254), body: text(body?.body, 5000) };
  if (!message.name || !message.body || !isEmail(message.email)) return fail('Please fill in your name, a valid email and a message.');
  const { error } = await adminClient().from('messages').insert(message);
  if (error) {
    console.error('contact:', error.message);
    return fail('Your message was not sent. Please try again.', 503);
  }
  return NextResponse.json({ ok: true });
}
