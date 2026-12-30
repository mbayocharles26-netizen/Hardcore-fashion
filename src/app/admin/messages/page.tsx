import type { Metadata } from 'next';
import { formatDate } from '@/lib/format';
import { requireStaff } from '@/lib/session';
import { setMessageDone } from '../actions';

export const metadata: Metadata = { title: 'Messages' };

export default async function Messages() {
  const { db } = await requireStaff();
  const { data, error } = await db.from('messages').select('*').order('is_done').order('created_at', { ascending: false }).limit(200);
  if (error) throw new Error(`Supabase: ${error.message}`);
  return (
    <>
      <h1 className="text-3xl font-bold">Messages</h1>
      {data.length === 0 && <p className="mt-6 text-lg">No messages yet.</p>}
      <ul className="mt-6 divide-y divide-line">
        {data.map((m) => (
          <li key={m.id} className={`py-5 ${m.is_done ? 'text-smoke' : ''}`}>
            <p className="font-semibold">{m.name} <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(m.email)}&su=${encodeURIComponent('Regarding your Hardcore Fashion message')}`} target="_blank" rel="noopener noreferrer" aria-label={`Email ${m.name} at ${m.email} with Gmail`} className="link font-normal">{m.email}</a> <span className="font-normal text-smoke">{formatDate(m.created_at)}</span></p>
            <p className="mt-2 max-w-prose whitespace-pre-line break-words">{m.body}</p>
            <form action={async () => { 'use server'; await setMessageDone(m.id, !m.is_done); }}><button className="link mt-2 py-1 text-sm">{m.is_done ? 'Mark as not done' : 'Mark as done'}</button></form>
          </li>
        ))}
      </ul>
    </>
  );
}
