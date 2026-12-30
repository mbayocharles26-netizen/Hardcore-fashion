'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';

type Review = { id: number; rating: number; body: string; created_at: string };

function Stars({ rating }: { rating: number }) {
  return <span className="tracking-wide" aria-label={`${rating} out of 5 stars`}>{'★'.repeat(rating)}{'☆'.repeat(5 - rating)}</span>;
}

export function ProductReviews({ productId, slug }: { productId: number; slug: string }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [myReview, setMyReview] = useState<Review | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`/api/reviews?productId=${productId}`).then(async (res) => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Reviews could not be loaded.');
      if (!active) return;
      setReviews(data.reviews);
      setMyReview(data.myReview);
      setSignedIn(data.signedIn);
      if (data.myReview) { setRating(data.myReview.rating); setBody(data.myReview.body); }
    }).catch((e: unknown) => {
      if (active) { setMessage(e instanceof Error ? e.message : 'Reviews could not be loaded.'); setLoadFailed(true); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [productId]);

  const average = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!rating) return setMessage('Choose a star rating first.');
    setSaving(true); setMessage('');
    try {
      const res = await fetch('/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId, rating, body }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'The review could not be saved.');
      setMyReview(data.review);
      setReviews((current) => [data.review, ...current.filter((review) => review.id !== data.review.id)]);
      setMessage('Your review has been saved.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'The review could not be saved.');
    } finally { setSaving(false); }
  }

  return (
    <section id="reviews" className="mt-20 scroll-mt-24 border-t border-line pt-10" aria-labelledby="reviews-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="reviews-heading" className="display text-3xl">Customer reviews</h2>
          <p className="mt-2 text-sm text-smoke">{reviews.length ? <><span className="mr-2 text-ink"><Stars rating={Math.round(average)} /></span>{average.toFixed(1)} from {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}</> : 'No reviews yet. Be the first to share your thoughts.'}</p>
        </div>
      </div>

      {loading ? <p className="mt-6 text-sm text-smoke">Loading reviews…</p> : loadFailed ? <p role="alert" className="mt-6 text-sm text-print">{message}</p> : (
        <div className="mt-7 grid gap-10 lg:grid-cols-[1fr_0.8fr]">
          <div>
            {reviews.length ? <ul className="divide-y divide-line border-y border-line">
              {reviews.map((review) => <li key={review.id} className="py-5">
                <p className="text-amber-700"><Stars rating={review.rating} /></p>
                <p className="mt-2 whitespace-pre-line leading-relaxed">{review.body}</p>
                <p className="mt-2 text-xs text-smoke">Customer · {new Date(review.created_at).toLocaleDateString()}</p>
              </li>)}
            </ul> : <p className="text-sm text-smoke">Reviews will appear here after customers share them.</p>}
          </div>

          <div className="bg-mist p-5 sm:p-6">
            <h3 className="text-lg font-semibold">{myReview ? 'Update your review' : 'Rate this product'}</h3>
            {signedIn ? <form onSubmit={submit} className="mt-4">
              <fieldset>
                <legend className="label">Your rating</legend>
                <div className="flex gap-1" role="radiogroup" aria-label="Your rating">
                  {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" role="radio" aria-checked={rating === value} aria-label={`${value} ${value === 1 ? 'star' : 'stars'}`} onClick={() => setRating(value)} className={`min-h-11 px-1 text-2xl ${rating >= value ? 'text-amber-700' : 'text-steel'}`}>★</button>)}
                </div>
              </fieldset>
              <label className="mt-4 block"><span className="label">Your review</span><textarea required minLength={10} maxLength={1000} rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What did you think of this product?" className="field" /></label>
              <button disabled={saving} className="btn mt-4 w-full">{saving ? 'Saving…' : myReview ? 'Update review' : 'Submit review'}</button>
              <p role="status" className="mt-3 min-h-5 text-sm">{message}</p>
            </form> : <div className="mt-3">
              <p className="text-sm text-smoke">Sign in to rate this product and leave a review.</p>
              <Link href={`/login?next=${encodeURIComponent(`/product/${slug}`)}`} className="btn btn-sm mt-4">Sign in to review</Link>
            </div>}
          </div>
        </div>
      )}
    </section>
  );
}
