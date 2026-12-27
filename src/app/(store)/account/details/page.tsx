import { DetailsForm } from '@/components/auth-forms';
import { requireUser } from '@/lib/session';
import type { Profile } from '@/lib/types';

export default async function Details() {
  const { db, userId, email } = await requireUser('/account/details');
  const { data, error } = await db.from('profiles').select('full_name,phone,address,city,country').eq('id', userId).single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return <><h1 className="display text-4xl">Details</h1><p className="mb-8 mt-3 text-smoke">Signed in as {email}. We use this address to fill in checkout.</p><DetailsForm profile={data as Profile} /></>;
}
