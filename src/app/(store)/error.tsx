'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div className="wrap pt-20"><h1 className="display text-4xl">Something went wrong</h1><p className="mt-4 text-lg">It&apos;s our side, not yours. Your cart is safe.</p><button onClick={reset} className="btn mt-6">Try again</button></div>;
}
