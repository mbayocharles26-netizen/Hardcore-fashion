import type { Metadata } from 'next';
import { formatDate } from '@/lib/format';
import { requireStaff } from '@/lib/session';
import { adminClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Cookie consent' };

export default async function CookieConsentPage() {
  await requireStaff();
  const db = adminClient();
  const [{ count: accepted, error: acceptedError }, { count: rejected, error: rejectedError }, { data: recent, error: recentError }] = await Promise.all([
    db.from('cookie_consent_logs').select('id', { count: 'exact', head: true }).eq('choice', 'accepted'),
    db.from('cookie_consent_logs').select('id', { count: 'exact', head: true }).eq('choice', 'rejected'),
    db.from('cookie_consent_logs').select('session_id,choice,created_at').order('created_at', { ascending: false }).limit(100),
  ]);
  const error = acceptedError ?? rejectedError ?? recentError;
  if (error) throw new Error(`Supabase: ${error.message}`);

  return (
    <>
      <h1 className="text-3xl font-bold">Cookie consent</h1>
      <p className="mt-2 text-smoke">These totals and recent choices use anonymous browser IDs. No customer names, emails, account IDs, or IP addresses are stored in this consent log.</p>
      <dl className="mt-6 grid max-w-lg grid-cols-2 gap-3">
        <div className="border border-line p-4"><dt className="text-sm text-smoke">Accepted optional cookies</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{accepted ?? 0}</dd></div>
        <div className="border border-line p-4"><dt className="text-sm text-smoke">Rejected optional cookies</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{rejected ?? 0}</dd></div>
      </dl>
      <h2 className="mt-10 text-xl font-semibold">Recent consent choices</h2>
      {recent?.length ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left">
            <thead><tr className="border-b border-line text-sm text-smoke"><th className="py-3 pr-4 font-medium">Browser ID</th><th className="py-3 pr-4 font-medium">Choice</th><th className="py-3 font-medium">Date</th></tr></thead>
            <tbody>{recent.map((entry) => <tr key={`${entry.session_id}-${entry.created_at}`} className="border-b border-line text-sm">
              <td className="py-3 pr-4 font-mono">{entry.session_id}</td>
              <td className="py-3 pr-4 capitalize">{entry.choice}</td>
              <td className="py-3">{formatDate(entry.created_at)} {new Date(entry.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kigali' })}</td>
            </tr>)}</tbody>
          </table>
        </div>
      ) : <p className="mt-3 text-smoke">No consent choices have been recorded yet.</p>}
    </>
  );
}
