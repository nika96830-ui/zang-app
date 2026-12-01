import assert from 'node:assert/strict';
import test from 'node:test';
import { corsFor } from '../supabase/functions/_shared/cors.js';
import { meetingCalendarDate, resolveDeadline } from '../supabase/functions/_shared/deadlines.js';

test('CORS allows exact production origins and an explicit list without preview lookalikes', () => {
  const request = (origin) => new Request('https://example.invalid', { headers: { Origin: origin } });
  const origin = 'https://zang.phoyenix.com';
  assert.equal(corsFor(request(origin)).headers['Access-Control-Allow-Origin'], origin);
  assert.equal(corsFor(request(origin + '.example.invalid')).allowed, false);
  const testOrigin = 'https://test.example.invalid';
  assert.equal(corsFor(request(testOrigin), origin + ', ' + testOrigin).allowed, true);
  assert.equal(corsFor(request(origin), testOrigin).allowed, false);
});

test('relative deadlines cross the new year and unsupported time zones fall back to UTC', () => {
  const timestamp = '2026-12-31T21:00:00Z';
  assert.equal(meetingCalendarDate(timestamp, 'Asia/Baku'), '2027-01-01');
  assert.equal(meetingCalendarDate(timestamp, 'unsupported'), '2026-12-31');
  assert.equal(resolveDeadline('2026-12-31', 'завтра', null, 1), '2027-01-01');
  assert.equal(resolveDeadline('2026-12-31', 'завтра', '2023-01-01', null), null);
  assert.equal(resolveDeadline('2026-12-31', 'срок в 2023 году', '2023-01-01', null), '2023-01-01');
});

test('Stripe remains disabled without explicit isolated sandbox configuration', async () => {
  const { stripeConfiguration } = await import('../supabase/functions/_shared/stripe-config.js');
  const env = { ZANG_STRIPE_SANDBOX_KEY: 'sk_test_synthetic', ZANG_STRIPE_SANDBOX_FREELANCE_PRICE: 'price_synthetic', ZANG_STRIPE_SANDBOX_ORIGIN: 'https://sandbox.example.invalid' };
  const check = () => stripeConfiguration((name) => env[name]);
  assert.equal(check(), null);
  env.ZANG_STRIPE_SANDBOX_ENABLED = 'true';
  assert.equal(check().origin, env.ZANG_STRIPE_SANDBOX_ORIGIN);
  env.ZANG_STRIPE_SANDBOX_ORIGIN = 'https://zang.phoyenix.com';
  assert.equal(check(), null);
  env.ZANG_STRIPE_SANDBOX_ORIGIN = 'https://sandbox.example.invalid';
  env.ZANG_STRIPE_SANDBOX_KEY = 'sk_live_synthetic';
  assert.equal(check(), null);
});
