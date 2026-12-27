import type { Metadata } from 'next';
import { ContactForm } from '@/components/auth-forms';

export const metadata: Metadata = { title: 'Contact' };

export default function Page() {
  return (
    <div className="wrap grid gap-12 pt-10 lg:grid-cols-2 lg:gap-24 lg:pt-14">
      <div>
        <h1 className="display text-4xl lg:text-5xl">Talk to us</h1>
        <p className="mt-5 max-w-md text-lg">Ask about sizes, an order or a return. WhatsApp is the quickest way to reach us.</p>
        <a className="btn mt-7" href="https://wa.me/250793465439" target="_blank" rel="noopener noreferrer">Message us on WhatsApp</a>
        <ul className="mt-8 space-y-2 text-lg">
          <li><a className="link" href="tel:+250793465439">+250 793 465 439</a></li>
          <li><a className="link" href="mailto:mbayofrancis23@icloud.com">mbayofrancis23@icloud.com</a></li>
        </ul>
      </div>
      <ContactForm />
    </div>
  );
}
