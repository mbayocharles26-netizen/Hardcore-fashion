'use client';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

/** Signs out in the browser and reloads, so nothing from the account stays on screen. */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    const { error } = await createClient().auth.signOut({ scope: 'local' });
    if (error) { console.error('sign out:', error.message); return setBusy(false); }
    window.location.assign('/');
  }
  return <button onClick={signOut} disabled={busy} className="ml-auto text-smoke hover:text-ink hover:underline">Sign out</button>;
}
