import { NextResponse } from 'next/server';
import { fail, isSameOrigin } from '@/lib/request';
import { adminClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail('Request blocked.', 403);
  const input = await request.json().catch(() => null);
  const choice = input?.choice;
  const sessionId = typeof input?.sessionId === 'string' ? input.sessionId : '';
  if (!['accepted', 'rejected'].includes(choice) || !UUID.test(sessionId)) return fail('Choose a valid cookie preference.');
  const { error } = await adminClient().from('cookie_consent_logs').insert({ session_id: sessionId, choice });
  if (error) {
    console.error('cookie consent log:', error.message);
    return fail('Your preference could not be recorded.', 503);
  }
  return NextResponse.json({ ok: true });
}
