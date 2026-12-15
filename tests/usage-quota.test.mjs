import test from "node:test";
import assert from "node:assert/strict";
import {
  FREE_MONTHLY_MEETING_LIMIT,
  FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT,
  TEAM_MONTHLY_AUDIO_SECONDS_LIMIT,
  TIME_TOPUP_SECONDS,
  getUsagePeriod,
  computeBonusConsumption,
} from "../supabase/functions/_shared/usage-quota.js";

test("free quota follows UTC calendar months, including year rollover", () => {
  const usage = getUsagePeriod({ plan: "free", subscription_status: null }, new Date("2026-12-31T23:59:59Z"));
  assert.equal(FREE_MONTHLY_MEETING_LIMIT, 5);
  assert.equal(usage.periodStart, "2026-12-01");
  assert.equal(usage.resetAt, "2027-01-01T00:00:00.000Z");
  assert.equal(usage.monthlySecondsLimit, null);
  assert.equal(usage.bonusSecondsAvailable, 0);
});

test("Freelance quota follows the billing period and caps audio at ten hours", () => {
  const usage = getUsagePeriod({ plan: "freelance", subscription_status: "active",
    current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" }, new Date("2026-11-20T12:00:00.000Z"));
  assert.equal(usage.periodStart, "2026-11-12");
  assert.equal(usage.resetAt, "2026-12-12T10:30:00.000Z");
  assert.equal(usage.monthlySecondsLimit, FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT);
  assert.equal(usage.monthlySecondsLimit, 36_000);
  assert.equal(usage.baseSecondsLimit, 36_000);
  assert.equal(usage.bonusSecondsAvailable, 0);
});

test("Team quota follows the billing period and caps audio at 35 hours", () => {
  const usage = getUsagePeriod({ plan: "team", subscription_status: "active",
    current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" }, new Date("2026-11-20T12:00:00.000Z"));
  assert.equal(TEAM_MONTHLY_AUDIO_SECONDS_LIMIT, 126_000);
  assert.equal(usage.plan, "team");
  assert.equal(usage.periodStart, "2026-11-12");
  assert.equal(usage.resetAt, "2026-12-12T10:30:00.000Z");
  assert.equal(usage.monthlyMeetingLimit > 1_000_000, true);
  assert.equal(usage.monthlySecondsLimit, TEAM_MONTHLY_AUDIO_SECONDS_LIMIT);
  assert.equal(usage.baseSecondsLimit, TEAM_MONTHLY_AUDIO_SECONDS_LIMIT);
});

test("trialing Team status also gets the Team quota, not just active", () => {
  const usage = getUsagePeriod({ plan: "team", subscription_status: "trialing",
    current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" }, new Date("2026-11-20T12:00:00.000Z"));
  assert.equal(usage.plan, "team");
  assert.equal(usage.monthlySecondsLimit, TEAM_MONTHLY_AUDIO_SECONDS_LIMIT);
});

test("a time top-up adds on top of the plan's base hours for both paid plans", () => {
  assert.equal(TIME_TOPUP_SECONDS, 18_000);
  const base = { subscription_status: "active", current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" };
  const now = new Date("2026-11-20T12:00:00.000Z");

  const team = getUsagePeriod({ plan: "team", bonus_seconds_balance: TIME_TOPUP_SECONDS, ...base }, now);
  assert.equal(team.baseSecondsLimit, TEAM_MONTHLY_AUDIO_SECONDS_LIMIT);
  assert.equal(team.bonusSecondsAvailable, TIME_TOPUP_SECONDS);
  assert.equal(team.monthlySecondsLimit, TEAM_MONTHLY_AUDIO_SECONDS_LIMIT + TIME_TOPUP_SECONDS);

  const freelance = getUsagePeriod({ plan: "freelance", bonus_seconds_balance: TIME_TOPUP_SECONDS, ...base }, now);
  assert.equal(freelance.monthlySecondsLimit, FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT + TIME_TOPUP_SECONDS);
});

test("an unset, zero, negative or non-numeric bonus balance never grants extra seconds", () => {
  const base = { plan: "freelance", subscription_status: "active", current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" };
  const now = new Date("2026-11-20T12:00:00.000Z");
  for (const bonus_seconds_balance of [undefined, null, 0, -100, Number.NaN, "18000"]) {
    const usage = getUsagePeriod({ ...base, bonus_seconds_balance }, now);
    assert.equal(usage.monthlySecondsLimit, FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT, `bonus_seconds_balance=${bonus_seconds_balance}`);
    assert.equal(usage.bonusSecondsAvailable, 0, `bonus_seconds_balance=${bonus_seconds_balance}`);
  }
});

test("canceled or otherwise unsupported subscription status falls back to the Free quota", () => {
  const base = { current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" };
  const now = new Date("2026-11-20T12:00:00.000Z");
  assert.equal(getUsagePeriod({ plan: "freelance", subscription_status: "canceled", ...base }, now).plan, "free");
  assert.equal(getUsagePeriod({ plan: "team", subscription_status: "canceled", ...base }, now).plan, "free");
  assert.equal(getUsagePeriod({ plan: "team", subscription_status: "past_due", ...base }, now).plan, "free");
  assert.equal(getUsagePeriod({ plan: "gold", subscription_status: "active", ...base }, now).plan, "free");
});

test("paid processing fails closed without a valid billing period, for Freelance and Team alike", () => {
  assert.throws(() => getUsagePeriod({ plan: "freelance", subscription_status: "active", current_period_start: null, current_period_end: null }), /BILLING_PERIOD_UNAVAILABLE/);
  assert.throws(() => getUsagePeriod({ plan: "team", subscription_status: "active", current_period_start: null, current_period_end: null }), /BILLING_PERIOD_UNAVAILABLE/);
  assert.throws(() => getUsagePeriod({ plan: "team", subscription_status: "trialing", current_period_start: "2026-12-12T10:30:00.000Z", current_period_end: "2026-11-12T10:30:00.000Z" }), /BILLING_PERIOD_UNAVAILABLE/);
});

test("a period rollover resets the base hours but a carried-over bonus balance still applies", () => {
  const novemberCycle = getUsagePeriod({ plan: "team", subscription_status: "active", bonus_seconds_balance: TIME_TOPUP_SECONDS,
    current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" }, new Date("2026-12-10T00:00:00.000Z"));
  assert.equal(novemberCycle.periodStart, "2026-11-12");
  assert.equal(novemberCycle.monthlySecondsLimit, TEAM_MONTHLY_AUDIO_SECONDS_LIMIT + TIME_TOPUP_SECONDS);

  // The billing provider rolls the subscription to the next cycle (current_period_start/end
  // updated by apply_subscription_event); the base 35h is fresh again, and any bonus the user
  // had not yet spent (unaffected by consume_bonus_seconds, since it is never called for unused
  // seconds) is still there — it is a purchased balance, not a monthly allotment.
  const decemberCycle = getUsagePeriod({ plan: "team", subscription_status: "active", bonus_seconds_balance: TIME_TOPUP_SECONDS,
    current_period_start: "2026-12-12T10:30:00.000Z", current_period_end: "2027-01-12T10:30:00.000Z" }, new Date("2026-12-20T00:00:00.000Z"));
  assert.equal(decemberCycle.periodStart, "2026-12-12");
  assert.equal(decemberCycle.monthlySecondsLimit, TEAM_MONTHLY_AUDIO_SECONDS_LIMIT + TIME_TOPUP_SECONDS);

  // Once consume_bonus_seconds has actually spent it (simulated here by a lower stored balance),
  // the next period must not hand the spent seconds back.
  const afterSpending = getUsagePeriod({ plan: "team", subscription_status: "active", bonus_seconds_balance: 0,
    current_period_start: "2027-01-12T10:30:00.000Z", current_period_end: "2027-02-12T10:30:00.000Z" }, new Date("2027-01-15T00:00:00.000Z"));
  assert.equal(afterSpending.monthlySecondsLimit, TEAM_MONTHLY_AUDIO_SECONDS_LIMIT);
});

test("computeBonusConsumption leaves the bonus untouched while usage stays within the base hours", () => {
  assert.equal(computeBonusConsumption({
    baseSecondsLimit: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT,
    usedSecondsAfterReservation: 30_000,
    durationSeconds: 1_000,
    bonusSecondsAvailable: TIME_TOPUP_SECONDS,
  }), 0);
  // Landing exactly on the base limit is still "within the base", not an overflow.
  assert.equal(computeBonusConsumption({
    baseSecondsLimit: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT,
    usedSecondsAfterReservation: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT,
    durationSeconds: 1_000,
    bonusSecondsAvailable: TIME_TOPUP_SECONDS,
  }), 0);
});

test("computeBonusConsumption spends only the part of the meeting that overflowed the base hours", () => {
  // 500s left in the base, a 2,000s meeting: 500 from the base, 1,500 from the bonus.
  assert.equal(computeBonusConsumption({
    baseSecondsLimit: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT,
    usedSecondsAfterReservation: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT - 500 + 2_000,
    durationSeconds: 2_000,
    bonusSecondsAvailable: TIME_TOPUP_SECONDS,
  }), 1_500);
});

test("computeBonusConsumption charges a meeting fully to the bonus once the base is already exhausted", () => {
  const usedBeforeThisMeeting = FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT + 4_000; // an earlier meeting already dipped into the bonus
  assert.equal(computeBonusConsumption({
    baseSecondsLimit: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT,
    usedSecondsAfterReservation: usedBeforeThisMeeting + 1_000,
    durationSeconds: 1_000,
    bonusSecondsAvailable: TIME_TOPUP_SECONDS - 4_000, // reflects the earlier meeting's spend
  }), 1_000);
});

test("computeBonusConsumption never reports spending more bonus than was actually available", () => {
  // Defensive clamp only: reserve_meeting_ai_usage's all-or-nothing check against
  // (base + bonusSecondsAvailable) means this should not happen in normal operation.
  assert.equal(computeBonusConsumption({
    baseSecondsLimit: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT,
    usedSecondsAfterReservation: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT + 10_000,
    durationSeconds: 10_000,
    bonusSecondsAvailable: 2_000,
  }), 2_000);
});

test("computeBonusConsumption is zero with no bonus, no base limit (Free plan), or no usable input", () => {
  assert.equal(computeBonusConsumption({ baseSecondsLimit: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT, usedSecondsAfterReservation: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT + 1_000, durationSeconds: 1_000, bonusSecondsAvailable: 0 }), 0);
  assert.equal(computeBonusConsumption({ baseSecondsLimit: null, usedSecondsAfterReservation: 1_000, durationSeconds: 1_000, bonusSecondsAvailable: TIME_TOPUP_SECONDS }), 0);
  assert.equal(computeBonusConsumption({ baseSecondsLimit: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT, usedSecondsAfterReservation: Number.NaN, durationSeconds: 1_000, bonusSecondsAvailable: TIME_TOPUP_SECONDS }), 0);
});
