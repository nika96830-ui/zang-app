import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { normalizeSubscriptionEvent, normalizeTopupEvent, verifyHmacSha256Hex } from '../supabase/functions/_shared/billing-events.js';
import { TIME_TOPUP_SECONDS } from '../supabase/functions/_shared/usage-quota.js';

const good = { provider: 'p', eventId: 'e1', eventType: 'subscription_created', userId: '00000000-0000-4000-8000-000000000001',
  plan: 'freelance', status: 'active', periodStart: '2026-11-12T10:00:00Z', periodEnd: '2026-12-12T10:00:00Z' };

test('normalizes a valid paid event', () => {
  const a = normalizeSubscriptionEvent(good);
  assert.equal(a.p_plan, 'freelance'); assert.equal(a.p_period_end, '2026-12-12T10:00:00.000Z'); assert.equal(a.p_cancel_at_period_end, false);
});
test('rejects unknown plan, bad user id and missing paid period', () => {
  assert.throws(() => normalizeSubscriptionEvent({ ...good, plan: 'gold' }), /plan/);
  assert.throws(() => normalizeSubscriptionEvent({ ...good, userId: 'x' }), /userId/);
  assert.throws(() => normalizeSubscriptionEvent({ ...good, periodEnd: null }), /period/);
  assert.throws(() => normalizeSubscriptionEvent(null), /provider/);
});
const goodTopup = { provider: 'p', eventId: 't1', userId: '00000000-0000-4000-8000-000000000001', secondsToAdd: TIME_TOPUP_SECONDS };

test('normalizes a valid time top-up event', () => {
  const a = normalizeTopupEvent(goodTopup);
  assert.equal(a.p_provider, 'p'); assert.equal(a.p_event_id, 't1'); assert.equal(a.p_seconds, TIME_TOPUP_SECONDS);
});
test('rejects a top-up with a bad user id, wrong amount, or no approved package at all', () => {
  assert.throws(() => normalizeTopupEvent({ ...goodTopup, userId: 'x' }), /userId/);
  assert.throws(() => normalizeTopupEvent({ ...goodTopup, secondsToAdd: TIME_TOPUP_SECONDS * 2 }), /secondsToAdd/);
  assert.throws(() => normalizeTopupEvent({ ...goodTopup, secondsToAdd: 0 }), /secondsToAdd/);
  assert.throws(() => normalizeTopupEvent(null), /provider/);
});
test('a duplicate top-up event id is a job for apply_time_topup\'s idempotency, not normalization',
  () => {
    // normalizeTopupEvent only shapes the RPC args; the same event normalizes the same way every
    // time it is retried/duplicated, and supabase/migrations/20261212000000_team_plan_and_topups.sql's
    // (provider, event_id) primary key is what actually makes applying it twice a no-op.
    const first = normalizeTopupEvent(goodTopup);
    const second = normalizeTopupEvent(goodTopup);
    assert.deepEqual(first, second);
  });
test('HMAC check accepts the right signature and rejects wrong or malformed ones', async () => {
  const body = '{"a":1}'; const sig = createHmac('sha256', 's3cret').update(body).digest('hex');
  assert.equal(await verifyHmacSha256Hex('s3cret', body, sig), true);
  assert.equal(await verifyHmacSha256Hex('s3cret', body + ' ', sig), false);
  assert.equal(await verifyHmacSha256Hex('other', body, sig), false);
  assert.equal(await verifyHmacSha256Hex('s3cret', body, 'zz'), false);
  assert.equal(await verifyHmacSha256Hex('', body, sig), false);
});
test('webhook skeleton never trusts unsigned requests and stays inert without a configured adapter', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../supabase/functions/billing-webhook/index.ts', import.meta.url), 'utf8');
  assert.ok(src.indexOf('verifyHmacSha256Hex(secret') < src.indexOf("rpc('apply_subscription_event'"));
  assert.match(src, /status: 501/);
});
