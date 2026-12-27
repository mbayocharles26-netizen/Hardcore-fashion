import 'server-only';
import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';

export async function requireUser(next: string) {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims) redirect(`/login?next=${encodeURIComponent(next)}`);
  return { db, userId: data.claims.sub, email: String(data.claims.email ?? '') };
}

/** Staff pages. The database checks staff access again on every read and write. */
export async function requireStaff() {
  const session = await requireUser('/admin');
  const { data, error } = await session.db.from('staff').select('user_id').eq('user_id', session.userId).maybeSingle();
  if (error) throw new Error(`Supabase: ${error.message}`);
  if (!data) redirect('/');
  return session;
}
