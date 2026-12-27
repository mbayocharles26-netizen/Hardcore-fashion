'use client';
import { useState } from 'react';
import { deleteUser, setUserActive } from '@/app/admin/actions';

export function UserActions({ userId, active, isSelf }: { userId: string; active: boolean; isSelf: boolean }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function changeStatus() {
    setBusy(true);
    setError('');
    const result = await setUserActive(userId, !active);
    setError(result.error ?? '');
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm('Permanently delete this account? This cannot be undone.')) return;
    setBusy(true);
    setError('');
    const result = await deleteUser(userId);
    setError(result.error ?? '');
    setBusy(false);
  }

  return <div className="flex flex-wrap items-center gap-3">
    {isSelf ? <span className="text-sm text-smoke">Current account</span> : <>
      <button type="button" onClick={changeStatus} disabled={busy} className="link text-sm disabled:opacity-50">{busy ? 'Saving…' : active ? 'Deactivate' : 'Reactivate'}</button>
      <button type="button" onClick={remove} disabled={busy} className="text-sm text-print underline disabled:opacity-50">Delete</button>
    </>}
    {error && <span role="alert" className="w-full text-sm text-print">{error}</span>}
  </div>;
}
