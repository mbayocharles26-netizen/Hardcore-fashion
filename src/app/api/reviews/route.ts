import { NextResponse } from 'next/server';
import { adminClient, createClient, publicClient } from '@/lib/supabase/server';
import { fail, isSameOrigin, text, withinLimit } from '@/lib/request';

type ReviewRow = { id: number; rating: number; body: string; created_at: string };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const productIdsParam = url.searchParams.get('productIds');
  if (productIdsParam) {
    const productIds = [...new Set(productIdsParam.split(',').map(Number))];
    if (!productIds.length || productIds.length > 100 || productIds.some((id) => !Number.isSafeInteger(id) || id < 1)) return fail('Choose valid products.');
    const { data, error } = await adminClient().from('product_reviews').select('product_id,rating').in('product_id', productIds);
    if (error) {
      console.error('product rating summaries:', error.message);
      return fail('Ratings are not available right now.', 503);
    }
    const ratings: Record<number, { average: number; count: number }> = {};
    for (const review of data) {
      const summary = ratings[review.product_id] ??= { average: 0, count: 0 };
      summary.average += review.rating;
      summary.count += 1;
    }
    for (const summary of Object.values(ratings)) summary.average = Math.round((summary.average / summary.count) * 10) / 10;
    return NextResponse.json({ ratings });
  }

  const productId = Number(url.searchParams.get('productId'));
  if (!Number.isSafeInteger(productId) || productId < 1) return fail('Choose a valid product.');

  const publicDb = publicClient();
  const { data: product, error: productError } = await publicDb.from('products').select('id').eq('id', productId).eq('is_active', true).maybeSingle();
  if (productError) return fail('Reviews are not available right now.', 503);
  if (!product) return fail('Product not found.', 404);

  const db = adminClient();
  const { data, error } = await db.from('product_reviews').select('id,rating,body,created_at')
    .eq('product_id', productId).order('created_at', { ascending: false }).limit(200);
  if (error) {
    console.error('product reviews:', error.message);
    return fail('Reviews are not available right now.', 503);
  }

  const sessionDb = await createClient();
  const { data: claims } = await sessionDb.auth.getClaims();
  const userId = claims?.claims.sub;
  let myReview: ReviewRow | null = null;
  if (userId) {
    const { data: mine, error: mineError } = await adminClient().from('product_reviews')
      .select('id,rating,body,created_at').eq('product_id', productId).eq('user_id', userId).maybeSingle();
    if (mineError) return fail('Your review could not be loaded.', 503);
    myReview = mine as ReviewRow | null;
  }
  return NextResponse.json({ reviews: data as ReviewRow[], myReview, signedIn: !!userId });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail('Request blocked.', 403);
  if (!(await withinLimit('product-review', 10, 3600))) return fail('Too many review attempts. Please try again later.', 429);

  const db = await createClient();
  const { data: claims } = await db.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return fail('Sign in to leave a review.', 401);

  const input = await request.json().catch(() => null);
  const productId = Number(input?.productId);
  const rating = Number(input?.rating);
  const body = text(input?.body, 1000);
  if (!Number.isSafeInteger(productId) || productId < 1 || !Number.isInteger(rating) || rating < 1 || rating > 5 || body.length < 10)
    return fail('Choose a rating and write at least 10 characters.');

  const { data: product, error: productError } = await db.from('products').select('id').eq('id', productId).eq('is_active', true).maybeSingle();
  if (productError) return fail('The review could not be saved. Please try again.', 503);
  if (!product) return fail('Product not found.', 404);

  const { data, error } = await adminClient().from('product_reviews')
    .upsert({ product_id: productId, user_id: userId, rating, body }, { onConflict: 'product_id,user_id' })
    .select('id,rating,body,created_at').single();
  if (error) {
    console.error('save product review:', error.message);
    return fail('The review could not be saved. Please try again.', 503);
  }
  return NextResponse.json({ review: data as ReviewRow });
}
