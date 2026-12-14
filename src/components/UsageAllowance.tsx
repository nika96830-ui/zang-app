import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import { getUsagePeriod } from '../../supabase/functions/_shared/usage-quota.js';

const labels = {
  az: { title: 'Qalan limit', time: 'emal müddəti', meetings: 'görüş', unavailable: 'Limit məlumatı əlçatan deyil' },
  en: { title: 'Remaining allowance', time: 'processing time', meetings: 'meetings', unavailable: 'Allowance unavailable' },
  tr: { title: 'Kalan limit', time: 'işleme süresi', meetings: 'toplantı', unavailable: 'Limit bilgisi kullanılamıyor' },
  ru: { title: 'Доступный лимит', time: 'время обработки', meetings: 'встреч', unavailable: 'Лимит недоступен' },
  de: { title: 'Verbleibendes Kontingent', time: 'Verarbeitungszeit', meetings: 'Besprechungen', unavailable: 'Kontingent nicht verfügbar' },
};

async function readAllowance(userId: string) {
  const readProfile = () => supabase.from('profiles')
    .select('plan,subscription_status,current_period_start,current_period_end')
    .eq('id', userId).maybeSingle();
  let { data: profile, error: profileError } = await readProfile();
  if (profileError) throw profileError;
  if (!profile) {
    const { error } = await supabase.from('profiles')
      .upsert({ id: userId }, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
    ({ data: profile, error: profileError } = await readProfile());
    if (profileError || !profile) throw profileError ?? new Error('Missing account profile');
  }
  const period = getUsagePeriod(profile);
  const { data: usage, error } = await supabase.rpc('get_zang_usage_snapshot', {
    p_period_start: period.periodStart,
  }).single<{ used_count: number; used_seconds: number; bonus_seconds: number }>();
  if (error || !usage) throw error ?? new Error('Missing usage snapshot');
  return period.monthlySecondsLimit === null
    ? { kind: 'meetings' as const, value: Math.max(0, period.monthlyMeetingLimit - usage.used_count) }
    : { kind: 'time' as const, value: Math.max(0, period.monthlySecondsLimit - usage.used_seconds) + usage.bonus_seconds };
}

type Allowance = Awaited<ReturnType<typeof readAllowance>>;

export function UsageAllowance() {
  const { locale, t } = useI18n();
  const { user } = useAuth();
  const userId = user?.id;
  const [result, setResult] = useState<{ owner: string; allowance: Allowance | null }>();
  useEffect(() => {
    if (!userId) return;
    let request = 0;
    const refresh = () => {
      const version = ++request;
      const apply = (allowance: Allowance | null) => {
        if (request === version) setResult({ owner: userId, allowance });
      };
      void readAllowance(userId).then(apply, () => apply(null));
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    const timer = window.setInterval(refresh, 30_000);
    return () => {
      request++;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [userId]);

  const copy = labels[locale];
  const allowance = result?.owner === userId ? result?.allowance : undefined;
  const unit = (value: number, unit: 'hour' | 'minute' | 'second') =>
    new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(value);
  let display = allowance === null ? copy.unavailable : t.loading;
  if (allowance?.kind === 'meetings') {
    display = new Intl.NumberFormat(locale).format(allowance.value) + ' ' + copy.meetings;
  }
  if (allowance?.kind === 'time') {
    const seconds = allowance.value;
    display = copy.time + ' · ' + [
      unit(Math.floor(seconds / 3600), 'hour'),
      unit(Math.floor(seconds % 3600 / 60), 'minute'),
      unit(seconds % 60, 'second'),
    ].join(' ');
  }
  return <section className="meeting-card">
    <h2 style={{ fontSize: '1rem' }}>{copy.title}</h2>
    <span role="status">{display}</span>
  </section>;
}
