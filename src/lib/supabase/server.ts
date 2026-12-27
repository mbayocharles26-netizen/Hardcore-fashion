import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient as createPlainClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Acts as the signed-in shopper or staff member. Row level security applies. */
export async function createClient() {
  const store = await cookies();
  return createServerClient(url, publishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server components cannot write cookies; proxy.ts does it instead.
        }
      },
    },
  });
}

/** Public catalogue reads. Uses no cookies, so pages stay cacheable. */
export const publicClient = () => createPlainClient(url, publishableKey, noSession);

/** Bypasses row level security. Server only: never pass its results on unchecked. */
export const adminClient = () => createPlainClient(url, process.env.SUPABASE_SECRET_KEY!, noSession);
