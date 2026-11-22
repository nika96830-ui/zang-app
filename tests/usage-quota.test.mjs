import test from "node:test";
import assert from "node:assert/strict";
import { FREE_MONTHLY_MEETING_LIMIT, FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT, getUsagePeriod } from "../supabase/functions/_shared/usage-quota.js";

test("free quota follows UTC calendar months, including year rollover", () => {
  const usage = getUsagePeriod({ plan: "free", subscription_status: null }, new Date("2026-12-31T23:59:59Z"));
  assert.equal(FREE_MONTHLY_MEETING_LIMIT, 5);
  assert.equal(usage.periodStart, "2026-12-01");
  assert.equal(usage.resetAt, "2027-01-01T00:00:00.000Z");
  assert.equal(usage.monthlySecondsLimit, null);
});

test("Freelance quota follows the billing period and caps audio at ten hours", () => {
  const usage = getUsagePeriod({ plan: "freelance", subscription_status: "active",
    current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" }, new Date("2026-11-20T12:00:00.000Z"));
  assert.equal(usage.periodStart, "2026-11-12");
  assert.equal(usage.resetAt, "2026-12-12T10:30:00.000Z");
  assert.equal(usage.monthlySecondsLimit, FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT);
  assert.equal(usage.monthlySecondsLimit, 36_000);
});

test("canceled or unsupported subscriptions receive the Free quota", () => {
  const base = { current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" };
  const now = new Date("2026-11-20T12:00:00.000Z");
  assert.equal(getUsagePeriod({ plan: "freelance", subscription_status: "canceled", ...base }, now).plan, "free");
  assert.equal(getUsagePeriod({ plan: "team", subscription_status: "active", ...base }, now).plan, "free");
});

test("paid processing fails closed without a valid billing period", () => {
  assert.throws(() => getUsagePeriod({ plan: "freelance", subscription_status: "active", current_period_start: null, current_period_end: null }), /BILLING_PERIOD_UNAVAILABLE/);
});
