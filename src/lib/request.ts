import 'server-only';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { adminClient } from './supabase/server';

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Blocks other websites from posting to our endpoints through a visitor's browser. */
export function isSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  return !!origin && URL.canParse(origin) && new URL(origin).host === request.headers.get('host');
}

export async function withinLimit(action: string, max: number, seconds: number) {
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  const { data, error } = await adminClient().rpc('within_rate_limit', {
    p_key: `${action}:${ip}`, p_max: max, p_seconds: seconds,
  });
  if (error) console.error('rate limit check failed:', error.message);
  return data === true;
}

export const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
export const isEmail = (v: string) => v.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v);
