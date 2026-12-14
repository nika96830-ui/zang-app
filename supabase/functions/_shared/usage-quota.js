export const FREE_MONTHLY_MEETING_LIMIT = 5;
export const TIME_TOPUP_SECONDS = 5 * 60 * 60;
export const FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT = 10 * 60 * 60;

// UTC monthly anniversary of the original billing start; clamp short months without drift.
function anniversary(start, offset) {
  const t = new Date(start.getTime());
  const day = t.getUTCDate();
  t.setUTCDate(1);
  t.setUTCMonth(t.getUTCMonth() + offset);
  const last = new Date(t.getTime());
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  t.setUTCDate(Math.min(day, last.getUTCDate()));
  return t;
}
export function getUsagePeriod(profile, now = new Date()) {
  const active = ['active', 'trialing'].includes(profile?.subscription_status ?? '');
  if (active && profile?.plan === 'team') {
    // No Team entitlement/seat allowance was approved by GERCON. Never silently grant Free.
    throw new Error('BILLING_PERIOD_UNAVAILABLE');
  }
  if (active && profile?.plan === 'freelance') {
    const start = profile.current_period_start ? new Date(profile.current_period_start) : null;
    const end = profile.current_period_end ? new Date(profile.current_period_end) : null;
    if (!start || !end || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start > now || end <= start || end <= now) {
      throw new Error('BILLING_PERIOD_UNAVAILABLE');
    }
    // Separate usage month from the subscription period; never extend paid access beyond end.
    let offset = (now.getUTCFullYear() - start.getUTCFullYear()) * 12 + now.getUTCMonth() - start.getUTCMonth();
    if (anniversary(start, offset) > now) offset--;
    const windowStart = anniversary(start, offset);
    const next = anniversary(start, offset + 1);
    const reset = next < end ? next : end;
    return { periodStart: windowStart.toISOString().slice(0, 10), resetAt: reset.toISOString(), monthlyMeetingLimit: 2_147_483_647, monthlySecondsLimit: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT, plan: 'freelance' };
  }
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { periodStart: periodStart.toISOString().slice(0, 10), resetAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(), monthlyMeetingLimit: FREE_MONTHLY_MEETING_LIMIT, monthlySecondsLimit: null, plan: 'free' };
}
