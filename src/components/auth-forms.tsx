'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useState } from 'react';
import { requestReset, saveDetails, signUp, trackOrder, type FormState } from '@/app/(store)/actions';
import { COUNTRIES } from '@/lib/format';
import { createClient } from '@/lib/supabase/client';
import type { Profile } from '@/lib/types';

export function Field({ label, name, ...props }: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <div><label htmlFor={name} className="label">{label}</label><input id={name} name={name} required className="field" {...props} /></div>;
}
const Message = ({ state }: { state: FormState }) => <div role="status">{(state.error || state.done) && <p className={`notice ${state.done ? 'border-ink' : ''}`}>{state.error ?? state.done}</p>}</div>;

export function LoginForm({ next }: { next: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError('');
    const { error } = await createClient().auth.signInWithPassword({ email: String(f.get('email')).trim(), password: String(f.get('password')) });
    if (error) {
      setError(error.code === 'invalid_credentials' ? 'That email and password do not match.'
        : error.code === 'email_not_confirmed' ? 'Confirm your email first. Check your inbox for our link.'
        : error.status === 429 ? 'Too many attempts. Please wait a minute.' : 'We could not sign you in. Check your connection and try again.');
      return setBusy(false);
    }
    router.replace(next); router.refresh();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
      <Message state={{ error }} />
      <button disabled={busy} className="btn w-full">{busy ? 'Signing in…' : 'Sign in'}</button>
      <div className="flex justify-between text-[0.95rem]"><Link className="link py-2" href={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link><Link className="link py-2" href="/forgot-password">Forgot password?</Link></div>
    </form>
  );
}

export function SignupForm({ next }: { next: string }) {
  const [state, action, busy] = useActionState(signUp, {});
  if (state.done) return <Message state={state} />;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Full name" name="name" autoComplete="name" maxLength={200} />
      <Field label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
      <Field label="Password (8 characters or more)" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} />
      <Message state={state} />
      <button disabled={busy} className="btn w-full">{busy ? 'Creating…' : 'Create account'}</button>
      <p className="text-[0.95rem]">Already have one? <Link className="link" href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, busy] = useActionState(requestReset, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Message state={state} />
      <button disabled={busy} className="btn w-full">Email me a link</button>
    </form>
  );
}

export function ResetForm() {
  const [state, setState] = useState<FormState>({});
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password: String(new FormData(e.currentTarget).get('password')) });
    if (error) {
      setState({ error: error.code === 'same_password' ? 'Choose a password you have not used here before.' : error.name === 'AuthSessionMissingError' ? 'This link has expired. Ask for a new one.' : 'Your password was not changed. Please try again.' });
      return setBusy(false);
    }
    router.replace('/account'); router.refresh();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="New password (8 characters or more)" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} />
      <Message state={state} />
      <button disabled={busy} className="btn w-full">Save password</button>
    </form>
  );
}

/** A button, not an automatic check: email scanners open links and would use up the one-time code. */
export function ConfirmButton({ type, tokenHash, next }: { type: 'signup' | 'recovery'; tokenHash: string; next: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function confirm() {
    setBusy(true); setError('');
    const { error } = await createClient().auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) { setError('This link has expired or was already used. Please ask for a new one.'); return setBusy(false); }
    router.replace(next); router.refresh();
  }
  return <div className="space-y-4"><Message state={{ error }} /><button onClick={confirm} disabled={busy} className="btn w-full">{type === 'signup' ? 'Confirm my email' : 'Continue'}</button></div>;
}

export function TrackForm() {
  const [state, action, busy] = useActionState(trackOrder, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Order number" name="number" placeholder="HC-" autoCapitalize="characters" maxLength={20} />
      <Field label="Email used for the order" name="email" type="email" autoComplete="email" />
      <Message state={state} />
      <button disabled={busy} className="btn w-full">Find my order</button>
    </form>
  );
}

export function DetailsForm({ profile }: { profile: Profile }) {
  const [state, action, busy] = useActionState(saveDetails, {});
  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <Field label="Full name" name="full_name" autoComplete="name" defaultValue={profile.full_name} maxLength={200} />
      <Field label="Phone" name="phone" type="tel" autoComplete="tel" defaultValue={profile.phone} required={false} maxLength={40} />
      <div className="sm:col-span-2"><Field label="Address or landmark" name="address" autoComplete="street-address" defaultValue={profile.address} required={false} maxLength={500} /></div>
      <Field label="City or district" name="city" autoComplete="address-level2" defaultValue={profile.city} required={false} maxLength={100} />
      <div><label htmlFor="country" className="label">Country</label><select id="country" name="country" defaultValue={profile.country} className="field">{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select></div>
      <div className="space-y-4 sm:col-span-2"><Message state={state} /><button disabled={busy} className="btn">Save details</button></div>
    </form>
  );
}

export function ContactForm() {
  const [state, setState] = useState<FormState>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setState({});
    try {
      const res = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      const data = await res.json();
      setState(res.ok ? { done: "Message sent. We'll reply by email." } : { error: data.error });
      if (res.ok) form.reset();
    } catch { setState({ error: 'No connection. Please try again.' }); }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Name" name="name" autoComplete="name" maxLength={200} />
      <Field label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
      <div><label htmlFor="body" className="label">Message</label><textarea id="body" name="body" required rows={5} maxLength={5000} className="field" /></div>
      <Message state={state} />
      <button disabled={busy} className="btn">Send message</button>
    </form>
  );
}
