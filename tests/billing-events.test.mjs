import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { normalizeSubscriptionEvent, verifyHmacSha256Hex } from '../supabase/functions/_shared/billing-events.js';

const good = { provider: 'p', eventId: 'e1', eventType: 'subscription_created', userId: '00000000-0000-4000-8000-000000000001',
  plan: 'freelance', status: 'active', subscriptionId:'sub_test', occurredAt:'2026-11-12T10:00:00Z', periodStart: '2026-11-12T10:00:00Z', periodEnd: '2026-12-12T10:00:00Z' };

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
  assert.ok(src.indexOf('verifyHmacSha256Hex(secret') < src.indexOf("rpc('apply_ordered_subscription_event'"));
  assert.match(src, /if \(!secret\).*status: 503/);
  assert.match(src, /msg === 'NOT_CONFIGURED' \? 501 : 400/);
});

test('ordered provider adapter requires event timestamp and subscription identity', () => {
  assert.throws(()=>normalizeSubscriptionEvent({...good,occurredAt:undefined}),/occurredAt/);
  assert.throws(()=>normalizeSubscriptionEvent({...good,subscriptionId:''}),/subscriptionId/);
  const args=normalizeSubscriptionEvent(good);
  assert.equal(args.p_occurred_at,'2026-11-12T10:00:00.000Z');
  assert.equal(args.p_subscription_id,'sub_test');
});
