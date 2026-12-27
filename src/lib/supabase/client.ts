import { createBrowserClient } from '@supabase/ssr';

// createBrowserClient returns one shared instance in the browser.
export const createClient = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
