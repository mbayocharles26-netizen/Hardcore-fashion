import type { Metadata } from 'next';
import { ResetForm } from '@/components/auth-forms';

export const metadata: Metadata = { title: 'New password' };

export default function Page() {
  return (
    <div className="mx-auto max-w-md px-4 pt-14 lg:pt-20">
      <h1 className="display mb-8 text-4xl">Choose a new password</h1>
      <ResetForm />
    </div>
  );
}
