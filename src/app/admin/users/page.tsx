import type { Metadata } from 'next';
import type { AuthUser } from '@supabase/supabase-js';
import { formatAmount, formatDate } from '@/lib/format';
import { requireStaff } from '@/lib/session';
import { adminClient } from '@/lib/supabase/server';
import { UserActions } from '@/components/admin/user-actions';

export const metadata: Metadata = { title: 'Users' };

export default async function UsersPage() {
  const session = await requireStaff();
  const db = adminClient();
  const users: AuthUser[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Supabase: ${error.message}`);
    users.push(...data.users);
    if (data.users.length < 1000) break;
  }

  const customerIdByEmail = new Map(
    users.flatMap((user) => user.email ? [[user.email.toLowerCase(), user.id] as const] : []),
  );
  const orderStats = new Map<string, { count: number; spentRwf: number }>();
  for (let start = 0; ; start += 1000) {
    const { data, error } = await db.from('orders').select('user_id,email,total,payment_status').order('id').range(start, start + 999);
    if (error) throw new Error(`Supabase: ${error.message}`);
    for (const order of data) {
      const userId = order.user_id ?? customerIdByEmail.get(order.email.toLowerCase());
      if (!userId) continue;
      const stats = orderStats.get(userId) ?? { count: 0, spentRwf: 0 };
      stats.count += 1;
      if (order.payment_status === 'paid') stats.spentRwf += order.total;
      orderStats.set(userId, stats);
    }
    if (data.length < 1000) break;
  }

  const { data: staff, error } = await db.from('staff').select('user_id');
  if (error) throw new Error(`Supabase: ${error.message}`);
  const staffIds = new Set(staff.map(({ user_id }) => user_id));
  const now = Date.now();
  users.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));

  return <>
    <h1 className="text-3xl font-bold">Users</h1>
    <p className="mt-2 text-smoke">{users.length} registered {users.length === 1 ? 'account' : 'accounts'}</p>
    <div className="mt-6 overflow-x-auto">
      <table className="w-full min-w-[980px] border-collapse text-left">
        <thead><tr className="border-b border-line text-sm text-smoke"><th className="py-3 pr-4 font-medium">Account</th><th className="py-3 pr-4 font-medium">Orders</th><th className="py-3 pr-4 font-medium">Spent (RWF)</th><th className="py-3 pr-4 font-medium">Joined</th><th className="py-3 pr-4 font-medium">Last sign in</th><th className="py-3 pr-4 font-medium">Status</th><th className="py-3 font-medium">Actions</th></tr></thead>
        <tbody>
          {users.map((user) => {
            const deactivated = Boolean(user.banned_until && new Date(user.banned_until).getTime() > now);
            const isSelf = user.id === session.userId;
            const stats = orderStats.get(user.id) ?? { count: 0, spentRwf: 0 };
            return <tr key={user.id} className="border-b border-line align-top">
              <td className="py-4 pr-4"><p className="font-medium">{user.email ?? 'No email address'}</p><p className="mt-1 text-xs text-smoke">{staffIds.has(user.id) ? 'Admin' : 'Customer'}{isSelf ? ' · You' : ''}</p></td>
              <td className="py-4 pr-4 text-sm tabular-nums">{staffIds.has(user.id) ? '—' : stats.count}</td>
              <td className="py-4 pr-4 text-sm tabular-nums">{staffIds.has(user.id) ? '—' : formatAmount(stats.spentRwf, 'RWF')}</td>
              <td className="py-4 pr-4 text-sm">{user.created_at ? formatDate(user.created_at) : '—'}</td>
              <td className="py-4 pr-4 text-sm">{user.last_sign_in_at ? formatDate(user.last_sign_in_at) : 'Never'}</td>
              <td className="py-4 pr-4 text-sm">{deactivated ? 'Deactivated' : 'Active'}</td>
              <td className="py-4"><UserActions userId={user.id} active={!deactivated} isSelf={isSelf} /></td>
            </tr>;
          })}
        </tbody>
      </table>
      {users.length === 0 && <p className="py-6 text-smoke">No accounts found.</p>}
    </div>
  </>;
}
