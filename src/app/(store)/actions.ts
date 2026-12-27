'use server';
import { redirect } from 'next/navigation';
import { adminClient, createClient } from '@/lib/supabase/server';
import { sendAuthEmail } from '@/lib/email';
import { COUNTRIES, safeNext } from '@/lib/format';
import { isEmail, text, withinLimit } from '@/lib/request';

export type FormState = { error?: string; done?: string };
const SLOW_DOWN = { error: 'Too many attempts. Please wait a while and try again.' };

export async function trackOrder(_: FormState, form: FormData): Promise<FormState> {
  if (!(await withinLimit('track', 20, 900))) return SLOW_DOWN;
  const number = text(form.get('number'), 20).toUpperCase(), email = text(form.get('email'), 254).toLowerCase();
  const { data } = await adminClient().from('orders').select('number,access_token').eq('number', number).eq('email', email).maybeSingle();
  if (!data) return { error: "We couldn't find an order with that number and email." };
  redirect(`/order/${data.number}?key=${data.access_token}`);
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  if (!(await withinLimit('signup', 6, 3600))) return SLOW_DOWN;
  const email = text(form.get('email'), 254).toLowerCase(), password = String(form.get('password') ?? '');
  if (!isEmail(email)) return { error: 'Please enter a valid email address.' };
  if (password.length < 8 || password.length > 72) return { error: 'Use a password between 8 and 72 characters.' };
  const done = { done: `Check ${email} for a link to finish. If you already have an account, sign in or reset your password instead.` };
  const { data, error } = await adminClient().auth.admin.generateLink({
    type: 'signup', email, password, options: { data: { full_name: text(form.get('name'), 200) } },
  });
  if (error) {
    if (error.code === 'email_exists' || error.code === 'user_already_exists') return done;
    if (error.code === 'weak_password') return { error: 'That password is too easy to guess. Please choose another.' };
    console.error('signup:', error.message);
    return { error: 'We could not create your account. Please try again.' };
  }
  const sent = await sendAuthEmail(email, 'signup', data.properties.hashed_token, safeNext(form.get('next'), '/account'));
  return sent ? done : { error: 'We could not send the confirmation email. Please try again later. You can still order without an account.' };
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  if (!(await withinLimit('reset', 6, 3600))) return SLOW_DOWN;
  const email = text(form.get('email'), 254).toLowerCase();
  if (!isEmail(email)) return { error: 'Please enter a valid email address.' };
  const { data, error } = await adminClient().auth.admin.generateLink({ type: 'recovery', email });
  if (!error) await sendAuthEmail(email, 'recovery', data.properties.hashed_token, '/reset-password');
  return { done: `If ${email} has an account, a link to choose a new password is on its way.` };
}

export async function saveDetails(_: FormState, form: FormData): Promise<FormState> {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims) redirect('/login?next=/account/details');
  const country = text(form.get('country'), 100);
  const { error } = await db.from('profiles').update({
    full_name: text(form.get('full_name'), 200), phone: text(form.get('phone'), 40), address: text(form.get('address'), 500),
    city: text(form.get('city'), 100), country: COUNTRIES.includes(country) ? country : 'Rwanda',
  }).eq('id', data.claims.sub);
  if (error) { console.error('profile:', error.message); return { error: 'Your details were not saved. Please try again.' }; }
  return { done: 'Saved.' };
}
