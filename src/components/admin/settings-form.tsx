'use client';
import { useActionState } from 'react';
import { saveSettings } from '@/app/admin/actions';
import type { Settings } from '@/lib/types';

export function SettingsForm({ settings: s }: { settings: Settings }) {
  const [state, action, busy] = useActionState(saveSettings, {} as { error?: string; done?: string });
  const field = (name: keyof Settings, label: string, step?: string) => (
    <label><span className="label">{label}</span><input name={name} required type={step ? 'number' : 'text'} step={step} min={step ? 0 : undefined} defaultValue={s[name]} className="field" /></label>
  );
  return (
    <form action={action} className="grid max-w-2xl gap-5 sm:grid-cols-2">
      {field('shipping_fee', 'Delivery fee in Rwanda (RWF, 0 for free)', '1')}
      {field('free_shipping_threshold', 'Free delivery from (RWF)', '1')}
      {field('usd_to_rwf', '1 USD in RWF', 'any')}
      {field('usd_to_lrd', '1 USD in LRD', 'any')}
      {field('momo_number', 'MTN MoMo number customers pay to')}
      <div className="space-y-3 sm:col-span-2"><p role="status" className={state.error || state.done ? 'notice' : ''}>{state.error ?? state.done}</p><button disabled={busy} className="btn">Save settings</button></div>
    </form>
  );
}
