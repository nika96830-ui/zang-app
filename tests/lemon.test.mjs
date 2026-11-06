import test from 'node:test';
import assert from 'node:assert/strict';
import { checkoutPriceDetails, lemonConfig, lemonSnapshot, verifyLemonSignature, trustedLemonUrl, lemonRequest, lemonList } from '../supabase/functions/_shared/lemon.js';
import { computeRevenueMetrics } from '../supabase/functions/_shared/revenue-metrics.js';
import { getUsagePeriod } from '../supabase/functions/_shared/usage-quota.js';
const config = { key: 'fake', storeId: '1', variantId: '2', testMode: true };
const now = new Date('2026-11-20T12:00:00Z');
const subscription = () => ({ id: '3', type: 'subscriptions', attributes: {
  store_id: 1, variant_id: 2, customer_id: 4, test_mode: true, status: 'active',
  first_subscription_item: { quantity: 1 }, created_at: '2026-11-12T10:30:00Z', updated_at: '2026-11-12T10:31:00Z',
  renews_at: '2026-12-12T10:30:00Z', ends_at: null, user_name: 'Test', user_email: 'test@example.com',
} });
const invoice = () => ({ id: '5', attributes: { subscription_id: 3, store_id: 1, customer_id: 4,
  test_mode: true, status: 'paid', refunded: false, refunded_amount: 0,
  created_at: '2026-11-12T10:30:00Z', updated_at: '2026-11-12T10:31:00Z', currency: 'AZN',
  subtotal: 1900, discount_total: 0, total: 1900 } });

test('configuration fails closed for missing credentials and live mode', () => {
  const env = { LEMONSQUEEZY_API_KEY: 'fake', LEMONSQUEEZY_STORE_ID: '1', LEMONSQUEEZY_VARIANT_FREELANCE: '2', LEMONSQUEEZY_TEST_MODE: 'true' };
  assert.deepEqual(lemonConfig((k) => env[k]), config);
  assert.throws(() => lemonConfig((k) => k === 'LEMONSQUEEZY_TEST_MODE' ? 'false' : env[k]));
  assert.throws(() => lemonConfig(() => undefined));
});
test('webhook HMAC verifies exact original bytes and rejects tampering', async () => {
  const bytes = new TextEncoder().encode('{"test":true}');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('test secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = Buffer.from(await crypto.subtle.sign('HMAC', key, bytes)).toString('hex');
  assert.equal(await verifyLemonSignature(bytes, signature, 'test secret'), true);
  assert.equal(await verifyLemonSignature(bytes, signature, 'other secret'), false);
  assert.equal(await verifyLemonSignature(new TextEncoder().encode('{}'), signature, 'test secret'), false);
  assert.equal(await verifyLemonSignature(bytes, null, 'test secret'), false);
});
test('checkout and portal only accept HTTPS Lemon Squeezy subdomains', () => {
  assert.match(trustedLemonUrl('https://test.lemonsqueezy.com/checkout/test'), /^https:/);
  for (const url of ['https://evil.com/', 'http://test.lemonsqueezy.com/', 'https://test.lemonsqueezy.com.evil.com/', 'https://user:pass@test.lemonsqueezy.com/']) assert.throws(() => trustedLemonUrl(url));
});
test('confirmed paid subscription grants ten hours for the actual invoice period', () => {
  const state = lemonSnapshot(subscription(), [invoice()], config, now);
  assert.equal(state.plan, 'freelance');
  assert.equal(state.current_period_start, '2026-11-12T10:30:00.000Z');
  const quota = getUsagePeriod(state, now);
  assert.equal(quota.monthlySecondsLimit, 36000);
});
test('unpaid, refunded, paused, expired and trial subscriptions cannot obtain paid AI access', () => {
  for (const status of ['past_due', 'unpaid', 'paused', 'expired', 'on_trial']) {
    const sub = subscription(); sub.attributes.status = status;
    assert.equal(lemonSnapshot(sub, [invoice()], config, now).plan, 'free');
  }
  assert.equal(lemonSnapshot(subscription(), [], config, now).plan, 'free');
  const refunded = invoice(); refunded.attributes.refunded = true;
  assert.equal(lemonSnapshot(subscription(), [refunded], config, now).plan, 'free');
});
test('cancellation keeps paid access only until the recorded expiration', () => {
  const sub = subscription(); sub.attributes.status = 'cancelled'; sub.attributes.ends_at = sub.attributes.renews_at;
  assert.equal(lemonSnapshot(sub, [invoice()], config, now).plan, 'freelance');
  assert.equal(lemonSnapshot(sub, [invoice()], config, new Date('2026-12-12T10:30:00Z')).plan, 'free');
});
test('wrong store, variant, live mode and quantity are rejected even with a valid signature', () => {
  for (const patch of [{ store_id: 9 }, { variant_id: 9 }, { test_mode: false }, { first_subscription_item: { quantity: 2 } }]) {
    const sub = subscription(); Object.assign(sub.attributes, patch);
    assert.throws(() => lemonSnapshot(sub, [invoice()], config, now));
  }
});
test('foreign invoice, future period and invalid renewal dates never grant allowance', () => {
  const other = invoice(); other.attributes.subscription_id = 99;
  assert.equal(lemonSnapshot(subscription(), [other], config, now).plan, 'free');
  const sub = subscription(); sub.attributes.renews_at = '2027-11-12T10:30:00Z';
  assert.equal(lemonSnapshot(sub, [invoice()], config, now).plan, 'free');
  const future = invoice(); future.attributes.created_at = '2026-11-25T10:30:00Z';
  assert.equal(lemonSnapshot(subscription(), [future], config, now).plan, 'free');
});
test('refunding newest invoice never falls back to an older paid invoice', () => {
  const sub = subscription(); sub.attributes.renews_at = '2027-01-12T10:30:00Z';
  const latest = invoice(); latest.attributes.created_at = '2026-12-12T10:30:00Z'; latest.attributes.refunded = true;
  latest.attributes.updated_at = '2026-12-13T10:30:00Z';
  const state = lemonSnapshot(sub, [invoice(), latest], config, new Date('2026-12-20'));
  assert.equal(state.plan, 'free');
  assert.equal(state.provider_updated_at, '2026-12-13T10:30:00.000Z');
});
test('API requests protect credentials and abort on redirects or incomplete pagination', async () => {
  let seen;
  await lemonRequest(config, '/subscriptions/3', {}, async (url, options) => {
    seen = { url, options }; return Response.json({ data: {} });
  });
  assert.equal(seen.url, 'https://api.lemonsqueezy.com/v1/subscriptions/3');
  assert.equal(seen.options.redirect, 'error');
  await assert.rejects(lemonRequest(config, '//evil.com', {}, () => {}));
  await assert.rejects(lemonList(config, '/subscriptions', async () => Response.json({ data: [] })));
});
test('owner revenue uses Lemon invoices, deducts refunds and does not mix currencies', () => {
  const data = computeRevenueMetrics({ subscriptions: [subscription()], invoices: [invoice()], now });
  assert.equal(data.currency, 'azn'); assert.equal(data.monthlyMetrics.at(-1).mrr, 19);
  assert.equal(data.monthlyMetrics.at(-1).collectedRevenue, 19);
  const refunded = invoice(); refunded.attributes.refunded_amount = 1900; refunded.attributes.status = 'refunded';
  const revenue = computeRevenueMetrics({ subscriptions: [], invoices: [refunded], now });
  assert.equal(revenue.monthlyMetrics.at(-1).collectedRevenue, 0);
});

test('an invoice exactly at a month boundary is counted in only one month', () => {
  const row = invoice(); row.attributes.created_at = '2026-11-01T00:00:00Z';
  const data = computeRevenueMetrics({ subscriptions: [subscription()], invoices: [row], now });
  assert.equal(data.monthlyMetrics.at(-2).collectedRevenue, 0);
  assert.equal(data.monthlyMetrics.at(-1).collectedRevenue, 19);
});


test('checkout preserves 19 AZN and records the provider USD preview without inventing an exchange rate', () => {
  const quote = checkoutPriceDetails({ currency:'AZN', subtotal:1900, subtotal_usd:1118, currency_rate:1.7 });
  assert.equal(quote.displaySubtotal,1900);
  assert.equal(quote.processingCurrency,'USD');
  assert.equal(quote.processingSubtotal,1118);
  for (const preview of [{currency:'USD',subtotal:1900,subtotal_usd:1900,currency_rate:1},
    {currency:'AZN',subtotal:3900,subtotal_usd:2294,currency_rate:1.7},
    {currency:'AZN',subtotal:1900}]) assert.throws(()=>checkoutPriceDetails(preview));
});
