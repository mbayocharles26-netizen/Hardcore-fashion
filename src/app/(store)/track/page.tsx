import type { Metadata } from 'next';
import { TrackForm } from '@/components/auth-forms';

export const metadata: Metadata = { title: 'Track an order' };

export default function Page() {
  return (
    <div className="mx-auto max-w-md px-4 pt-14 lg:pt-20">
      <h1 className="display mb-8 text-4xl">Track an order</h1>
      <p className="mb-6 text-lg">Your order number is in the email we sent you.</p>
      <TrackForm />
    </div>
  );
}
