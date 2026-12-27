// Gives an existing account access to /admin.  Usage: npm run make-admin -- person@example.com
import { createClient } from '@supabase/supabase-js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error('Usage: npm run make-admin -- person@example.com');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
for (let page = 1; ; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  const user = data.users.find((u) => u.email === email);
  if (user) {
    const { error: e } = await db.from('staff').upsert({ user_id: user.id });
    if (e) throw e;
    console.log('Done. That account can now open /admin.');
    break;
  }
  if (data.users.length < 1000) {
    console.error('No account with that email. Create it on the site first, then run this again.');
    process.exit(1);
  }
}
