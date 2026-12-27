import type { Metadata } from 'next';
import { ForgotForm } from '@/components/auth-forms';

export const metadata: Metadata = { title: 'Forgot password' };

export default function Page() {
  return (
    <div className="mx-auto max-w-md px-4 pt-14 lg:pt-20">
      <h1 className="display mb-8 text-4xl">Forgot your password?</h1>
      <ForgotForm />
    </div>
  );
}
