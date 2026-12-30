'use client';

import { createContext, useContext, useEffect, useState } from 'react';

type Summary = { average: number; count: number };
const RatingsContext = createContext<Record<number, Summary> | null>(null);

export function ProductRatingSummaries({ productIds, children }: { productIds: number[]; children: React.ReactNode }) {
  const [ratings, setRatings] = useState<Record<number, Summary>>({});

  useEffect(() => {
    if (!productIds.length) return;
    let active = true;
    fetch(`/api/reviews?productIds=${productIds.join(',')}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Ratings are unavailable.');
        if (active) setRatings(data.ratings ?? {});
      })
      .catch(() => { if (active) setRatings({}); });
    return () => { active = false; };
  }, [productIds]);

  return <RatingsContext.Provider value={ratings}>{children}</RatingsContext.Provider>;
}

export function ProductRatingSummary({ productId }: { productId: number }) {
  const ratings = useContext(RatingsContext);
  if (ratings === null) return null;
  const summary = ratings[productId];
  if (!summary?.count) return <p className="mt-1 text-xs text-smoke">No ratings yet</p>;
  const stars = Math.round(summary.average);
  return (
    <p className="mt-1 flex items-center gap-1.5 text-sm" aria-label={`${summary.average.toFixed(1)} out of 5 stars from ${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}`}>
      <span aria-hidden="true" className="tracking-wide text-amber-700">{'★'.repeat(stars)}{'☆'.repeat(5 - stars)}</span>
      <span className="text-xs text-smoke">{summary.average.toFixed(1)} ({summary.count})</span>
    </p>
  );
}
