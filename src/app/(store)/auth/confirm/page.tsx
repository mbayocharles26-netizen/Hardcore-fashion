import type { Metadata } from 'next';
import { ConfirmButton } from '@/components/auth-forms';
import { safeNext } from '@/lib/format';

export const metadata: Metadata = { title: 'Confirm', robots: { index: false }, referrer: 'no-referrer' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const type = q.type === 'recovery' ? 'recovery' : 'signup';
  return (
    <div className="mx-auto max-w-md px-4 pt-14 lg:pt-20">
      <h1 className="display mb-8 text-4xl">{type === 'signup' ? 'One last step' : 'Reset your password'}</h1>
      <ConfirmButton type={type} tokenHash={q.token_hash ?? ''} next={safeNext(q.next, '/account')} />
    </div>
  );
}
