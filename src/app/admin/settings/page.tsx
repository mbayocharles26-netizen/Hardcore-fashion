import type { Metadata } from 'next';
import { SettingsForm } from '@/components/admin/settings-form';
import { requireStaff } from '@/lib/session';
import type { Settings } from '@/lib/types';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const { db } = await requireStaff();
  const { data, error } = await db.from('store_settings').select('*').single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return <><h1 className="mb-6 text-3xl font-bold">Settings</h1><SettingsForm settings={data as Settings} /></>;
}
