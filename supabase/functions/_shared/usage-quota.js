// Plan limits (docs/BILLING.md, AGENTS.md "Утверждённые требования бизнеса"):
//   Free:      5 meetings/month, no audio-seconds cap of its own.
//   Freelance: unlimited meeting count, 10 hours of audio/month.
//   Team:      unlimited meeting count, 35 hours of audio/month (up to 5 seats; ZANG does not
//              yet pool usage across seats — see the note on TEAM_MONTHLY_AUDIO_SECONDS_LIMIT).
// Time top-up: +5 hours (18,000 seconds) added on top of the plan's base hours, for 9 AZN,
//   without buying a new plan. Consumed only after the base hours for the period are used up,
//   and never reset by a period rollover on its own (see computeBonusConsumption below).
export const FREE_MONTHLY_MEETING_LIMIT = 5;
export const FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT = 10 * 60 * 60;
// NOTE: a Team plan's quota is tracked per owning profile (same as Freelance), not pooled
// across the up to 5 seats mentioned in docs/BILLING.md. Multi-seat pooling needs a shared
// team/account identifier that does not exist in the current schema (profiles/meetings are
// both keyed by a single user_id) and is out of scope for this change; tracked as a follow-up.
export const TEAM_MONTHLY_AUDIO_SECONDS_LIMIT = 35 * 60 * 60;
// The only approved top-up package today (docs/BILLING.md: "+5 hours for 9 AZN"). Keep this in
// sync with billing-events.js's normalizeTopupEvent, which rejects any other seconds value.
export const TIME_TOPUP_SECONDS = 5 * 60 * 60; // 18,000 seconds

// A profile's bonus_seconds_balance (supabase/migrations/20261212000000_team_plan_and_topups.sql)
// never resets on its own — it is only ever changed server-side, atomically, by
// apply_time_topup (adds a confirmed top-up) and consume_bonus_seconds (spends it once audio
// actually uses it). Treat a missing/invalid value as 0 rather than throwing: a profile that
// predates the bonus column, or a corrupt read, must never grant free extra hours.
function readBonusSeconds(profile) {
  const raw = profile?.bonus_seconds_balance;
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

function paidAllowance(profile, now, plan, baseSecondsLimit) {
  const periodStart = profile.current_period_start ? new Date(profile.current_period_start) : null;
  const periodEnd = profile.current_period_end ? new Date(profile.current_period_end) : null;
  if (
    !periodStart ||
    !periodEnd ||
    !Number.isFinite(periodStart.getTime()) ||
    !Number.isFinite(periodEnd.getTime()) ||
    periodStart > now ||
    periodEnd <= periodStart ||
    periodEnd <= now
  ) {
    throw new Error("BILLING_PERIOD_UNAVAILABLE");
  }
  const bonusSeconds = readBonusSeconds(profile);
  return {
    periodStart: periodStart.toISOString().slice(0, 10),
    resetAt: periodEnd.toISOString(),
    monthlyMeetingLimit: 2_147_483_647,
    // The combined ceiling actually enforced by reserve_meeting_ai_usage this period.
    monthlySecondsLimit: baseSecondsLimit + bonusSeconds,
    // The plan's own hours, with no top-up included — callers that need to know how much of a
    // reservation dipped into the paid top-up (to spend it exactly once) use this plus
    // computeBonusConsumption, instead of re-deriving it from monthlySecondsLimit.
    baseSecondsLimit,
    bonusSecondsAvailable: bonusSeconds,
    plan,
  };
}

export function getUsagePeriod(profile, now = new Date()) {
  const status = profile?.subscription_status ?? "";
  const hasPaidAccess = ["active", "trialing"].includes(status);

  if (profile?.plan === "team" && hasPaidAccess) {
    return paidAllowance(profile, now, "team", TEAM_MONTHLY_AUDIO_SECONDS_LIMIT);
  }
  if (profile?.plan === "freelance" && hasPaidAccess) {
    return paidAllowance(profile, now, "freelance", FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT);
  }

  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return {
    periodStart: periodStart.toISOString().slice(0, 10),
    resetAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(),
    monthlyMeetingLimit: FREE_MONTHLY_MEETING_LIMIT,
    monthlySecondsLimit: null,
    baseSecondsLimit: null,
    bonusSecondsAvailable: 0,
    plan: "free",
  };
}

// How many of the purchased top-up seconds a just-reserved meeting actually used, so the
// caller can spend exactly that much from profiles.bonus_seconds_balance (via
// consume_bonus_seconds) and never regenerate it on the next billing period.
//
// usedSecondsAfterReservation: total audio-seconds used in the period, *including* the meeting
//   that was just reserved (this is reserve_meeting_ai_usage's `used_seconds` return value).
// durationSeconds: the just-reserved meeting's own audio length.
// baseSecondsLimit: the plan's own hours for the period, with no top-up (null/0 for Free,
//   which never has a seconds limit or a bonus balance to spend).
// bonusSecondsAvailable: the profile's bonus balance *before* this reservation.
//
// Reservation is all-or-nothing against (baseSecondsLimit + bonusSecondsAvailable), so after a
// successful reservation the overflow past the base can never exceed the bonus balance that was
// available — this only defends against that invariant being violated elsewhere (e.g. a stale
// bonus read), it should never actually clamp in normal operation.
export function computeBonusConsumption({
  baseSecondsLimit,
  usedSecondsAfterReservation,
  durationSeconds,
  bonusSecondsAvailable,
}) {
  if (!baseSecondsLimit || !Number.isFinite(baseSecondsLimit)) return 0;
  if (!Number.isFinite(usedSecondsAfterReservation) || !Number.isFinite(durationSeconds)) return 0;
  const bonusAvailable = Number.isFinite(bonusSecondsAvailable) && bonusSecondsAvailable > 0 ? bonusSecondsAvailable : 0;
  if (bonusAvailable <= 0) return 0;
  const usedBeforeReservation = usedSecondsAfterReservation - durationSeconds;
  const overflowIntoBonus = Math.max(0, usedSecondsAfterReservation - Math.max(baseSecondsLimit, usedBeforeReservation));
  return Math.max(0, Math.min(overflowIntoBonus, durationSeconds, bonusAvailable));
}
