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

test("canceled subscriptions receive Free; active Team fails closed until approved", () => {
  const base = { current_period_start: "2026-11-12T10:30:00.000Z", current_period_end: "2026-12-12T10:30:00.000Z" };
  const now = new Date("2026-11-20T12:00:00.000Z");
  assert.equal(getUsagePeriod({ plan: "freelance", subscription_status: "canceled", ...base }, now).plan, "free");
  assert.throws(() => getUsagePeriod({ plan: "team", subscription_status: "active", ...base }, now), /BILLING_PERIOD_UNAVAILABLE/);
});

test("paid processing fails closed without a valid billing period", () => {
  assert.throws(() => getUsagePeriod({ plan: "freelance", subscription_status: "active", current_period_start: null, current_period_end: null }), /BILLING_PERIOD_UNAVAILABLE/);
});

test('annual paid quota renews monthly at UTC anniversary, without short-month drift', () => {
  const profile = {plan:'freelance',subscription_status:'active',current_period_start:'2026-01-31T10:00:00Z',current_period_end:'2027-01-31T10:00:00Z'};
  for (const [now,start,reset] of [
    ['2026-02-28T09:59:59Z','2026-01-31','2026-02-28T10:00:00.000Z'],
    ['2026-02-28T10:00:00Z','2026-02-28','2026-03-31T10:00:00.000Z'],
    ['2026-03-31T10:00:00Z','2026-03-31','2026-04-30T10:00:00.000Z'],
    ['2027-01-31T09:59:59Z','2026-12-31','2027-01-31T10:00:00.000Z'],
  ]) { const u=getUsagePeriod(profile,new Date(now)); assert.equal(u.periodStart,start); assert.equal(u.resetAt,reset); assert.equal(u.monthlySecondsLimit,36000); }
  assert.throws(()=>getUsagePeriod(profile,new Date('2027-01-31T10:00:00Z')), /BILLING_PERIOD_UNAVAILABLE/);
});
test('cancel at period end does not terminate access early; shortened period caps quota window',()=>{
  const p={plan:'freelance',subscription_status:'active',cancel_at_period_end:true,current_period_start:'2026-12-10T12:00:00Z',current_period_end:'2027-01-01T00:00:00Z'};
  assert.equal(getUsagePeriod(p,new Date('2026-12-31T23:59:59Z')).resetAt,'2027-01-01T00:00:00.000Z');
  assert.throws(()=>getUsagePeriod(p,new Date('2027-01-01T00:00:00Z')), /BILLING_PERIOD_UNAVAILABLE/);
});


test('trialing Freelance retains the monthly allowance; invalid dates fail closed', () => {
  const p = {plan:'freelance', subscription_status:'trialing', current_period_start:'2026-01-31T10:00:00Z', current_period_end:'2027-01-31T10:00:00Z'};
  const now = new Date('2026-03-01T00:00:00Z');
  assert.equal(getUsagePeriod(p, now).monthlySecondsLimit, 36000);
  for (const patch of [{current_period_start:'invalid'}, {current_period_end:'invalid'}, {current_period_start:'2026-04-01'}, {current_period_end:'2026-02-01'}]) {
    assert.throws(() => getUsagePeriod({...p,...patch},now), /BILLING_PERIOD_UNAVAILABLE/);
  }
});

test('public Free allowance and Team fail-closed policy remain unchanged', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  const free = getUsagePeriod({plan:'free'}, now);
  assert.equal(free.monthlyMeetingLimit, 5);
  assert.equal(free.monthlySecondsLimit, null);
  for (const status of ['active','trialing']) assert.throws(() => getUsagePeriod({plan:'team',subscription_status:status},now), /BILLING_PERIOD_UNAVAILABLE/);
});
