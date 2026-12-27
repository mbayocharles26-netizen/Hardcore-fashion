import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignupForm } from '@/components/auth-forms';
import { safeNext } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Create an account' };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next, '/account');
  const { data } = await (await createClient()).auth.getClaims();
  if (data?.claims) redirect(next);
  return (
    <div className="mx-auto max-w-md px-4 pt-14 lg:pt-20">
      <h1 className="display mb-8 text-4xl">Create an account</h1>
      <SignupForm next={next} />
    </div>
  );
}
