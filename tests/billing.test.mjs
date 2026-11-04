import test from "node:test";
import assert from "node:assert/strict";
import {
  FREE_MONTHLY_MEETING_LIMIT,
  FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT,
  getUsagePeriod,
} from "../supabase/functions/_shared/usage-quota.js";
import { computeRevenueMetrics } from "../supabase/functions/_shared/revenue-metrics.js";

test("free quota follows UTC calendar months, including year rollover", () => {
  const usage = getUsagePeriod({ plan: "free", subscription_status: null }, new Date("2026-12-31T23:59:59Z"));
  assert.equal(FREE_MONTHLY_MEETING_LIMIT, 5);
  assert.equal(usage.periodStart, "2026-12-01");
  assert.equal(usage.resetAt, "2027-01-01T00:00:00.000Z");
  assert.equal(usage.monthlySecondsLimit, null);
});

test("Freelance quota follows the Stripe billing period and caps audio at ten hours", () => {
  const usage = getUsagePeriod({
    plan: "freelance",
    subscription_status: "active",
    current_period_start: "2026-11-12T10:30:00.000Z",
    current_period_end: "2026-12-12T10:30:00.000Z",
  }, new Date("2026-11-20T12:00:00.000Z"));
  assert.equal(usage.periodStart, "2026-11-12");
  assert.equal(usage.resetAt, "2026-12-12T10:30:00.000Z");
  assert.equal(usage.monthlySecondsLimit, FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT);
  assert.equal(usage.monthlySecondsLimit, 36_000);
});

test("canceled or unsupported subscriptions receive the Free quota without affecting saved data", () => {
  const usage = getUsagePeriod({
    plan: "freelance",
    subscription_status: "canceled",
    current_period_start: "2026-11-12T10:30:00.000Z",
    current_period_end: "2026-12-12T10:30:00.000Z",
  }, new Date("2026-11-20T12:00:00.000Z"));
  assert.equal(usage.plan, "free");
  assert.equal(usage.monthlyMeetingLimit, 5);
  const teamUsage = getUsagePeriod({
    plan: "team",
    subscription_status: "active",
    current_period_start: "2026-11-12T10:30:00.000Z",
    current_period_end: "2026-12-12T10:30:00.000Z",
  }, new Date("2026-11-20T12:00:00.000Z"));
  assert.equal(teamUsage.plan, "free");
});

test("paid AI processing fails closed when Stripe has not supplied a valid period", () => {
  assert.throws(() => getUsagePeriod({
    plan: "freelance",
    subscription_status: "active",
    current_period_start: null,
    current_period_end: null,
  }), /BILLING_PERIOD_UNAVAILABLE/);
});

test("revenue metrics report AZN MRR, subscription movement, and collected invoices", () => {
  const now = new Date("2026-11-15T12:00:00.000Z");
  const { monthlyMetrics, topCustomers, currency } = computeRevenueMetrics({
    now,
    subscriptions: [{
      id: "sub_test",
      customer: { id: "cus_test", name: "Test customer", email: "test@example.com" },
      created: Math.floor(new Date("2026-11-02T00:00:00.000Z").getTime() / 1000),
      status: "active",
      items: { data: [{ quantity: 1, price: { currency: "azn", unit_amount: 1900, recurring: { interval: "month", interval_count: 1 } } }] },
    }],
    invoices: [{
      status: "paid",
      currency: "azn",
      customer: { id: "cus_test", name: "Test customer", email: "test@example.com" },
      status_transitions: { paid_at: Math.floor(new Date("2026-11-03T00:00:00.000Z").getTime() / 1000) },
      amount_paid: 1900,
    }],
  });
  const currentMonth = monthlyMetrics.at(-1);
  assert.equal(currency, "azn");
  assert.equal(currentMonth.month, "2026-11");
  assert.equal(currentMonth.mrr, 19);
  assert.equal(currentMonth.newMrr, 19);
  assert.equal(currentMonth.collectedRevenue, 19);
  assert.equal(topCustomers[0].email, "test@example.com");
});
