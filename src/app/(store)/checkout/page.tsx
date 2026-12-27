import type { Metadata } from 'next';
import { CheckoutForm } from '@/components/checkout-form';
import { flutterwaveEnabled, flutterwaveTestMode } from '@/lib/flutterwave';
import { createClient } from '@/lib/supabase/server';
import type { Profile } from '@/lib/types';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

export default async function Checkout() {
  const db = await createClient();
  const { data: claims } = await db.auth.getClaims();
  const user = claims?.claims;
  const { data: profile } = user
    ? await db.from('profiles').select('full_name,phone,address,city,country').eq('id', user.sub).maybeSingle()
    : { data: null };
  return (
    <div className="wrap pt-10 lg:pt-14">
      <h1 className="display text-4xl lg:text-5xl">Checkout</h1>
      <CheckoutForm email={(user?.email as string) ?? ''} profile={profile as Profile | null} card={flutterwaveEnabled()} testMode={flutterwaveTestMode()} />
    </div>
  );
}
