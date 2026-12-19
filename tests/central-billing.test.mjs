import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFERS, centralBillingClient, checkoutHandler, ZANG_ORIGIN } from '../supabase/functions/_shared/central-billing.js';

const customerId = '11111111-1111-4111-8111-111111111111';
const attemptId = '22222222-2222-4222-8222-222222222222';
const offerId = 'zang-addon-5h';
const fixtureOffers = Object.entries(OFFERS).map(([offerId, info]) => ({ offerId, ...info, active: true, currency: 'EUR' }));
const reply = data => Response.json(data);
function fixture({ offers = fixtureOffers, checkout = { checkoutUrl: 'https://checkout.stripe.com/c/mock', sessionId: 'mock-session', paid: false } } = {}) {
  const calls = [], mappings = [];
  const client = centralBillingClient({ appKey: 'synthetic-test-not-a-real-secret-00000000', fetchImpl: async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/offers')) return reply({ offers });
    if (url.endsWith('/entitlements/me')) return reply({ active: false });
    return reply(checkout);
  } });
  const request = (body, headers = {}, method = 'POST') => new Request('https://zang.example.invalid/create-checkout', {
    method, headers: { 'Content-Type': 'application/json', Origin: ZANG_ORIGIN, Authorization: 'Bearer synthetic-test', ...headers },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
  const handler = checkoutHandler({ enabled: true, authenticate: async () => customerId, getClient: () => client, recordCheckout: async m => { mappings.push(m); return true; } });
  return { calls, client, handler, request, mappings };
}
test('exact five gross EUR offers, no Starter checkout', () => {
  assert.deepEqual(Object.values(OFFERS).map(o => o.amountMinor), [1000, 9500, 3200, 32000, 500]);
  assert.equal(Object.keys(OFFERS).length, 5);
  assert.equal(OFFERS.starter, undefined);
});
test('locked handler makes no auth or upstream calls', async () => {
  const { request } = fixture();
  const locked = checkoutHandler({ authenticate: () => assert.fail(), getClient: () => assert.fail() });
  assert.equal((await locked(request({ offerId, attemptId }))).status, 503);
});
test('stable customer-bound idempotency, fixed return and no client price', async () => {
  const { client, calls } = fixture();
  for (let i = 0; i < 2; i++) await client.createCheckout({ offerId, customerId, attemptId });
  const first = JSON.parse(calls[1].options.body);
  assert.deepEqual(first, JSON.parse(calls[3].options.body));
  assert.equal(first.externalCustomerId, customerId);
  assert.equal(first.offerId, offerId);
  assert.equal(first.returnPath, '/billing/return');
  assert.match(first.idempotencyKey, /^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(first).sort(), ['externalCustomerId', 'idempotencyKey', 'offerId', 'returnPath']);
  await client.createCheckout({ offerId, customerId: attemptId, attemptId });
  assert.notEqual(first.idempotencyKey, JSON.parse(calls[5].options.body).idempotencyKey);
  assert.equal(calls[0].url, 'https://hs-simple-control.vercel.app/v1/apps/zang/offers');
  assert.equal(calls[0].options.redirect, 'error');
});
test('reject forged user, price, redirect, unknown offer, invalid idempotency and unauthorized requests', async () => {
  const { handler, request, calls } = fixture();
  const good = { offerId, attemptId };
  for (const body of [{ ...good, externalCustomerId: attemptId }, { ...good, amountMinor: 1 }, { ...good, returnPath: '//evil.invalid' }, { ...good, offerId: 'starter' }, { ...good, attemptId: '' }]) {
    assert.equal((await handler(request(body))).status, 400);
  }
  assert.equal((await handler(request(good, { Authorization: '' }))).status, 401);
  assert.equal((await handler(request(good, { Origin: 'https://evil.invalid' }))).status, 403);
  assert.equal(calls.length, 0);
});
test('valid session uses authenticated user and returns only URL and session', async () => {
  const { handler, request, calls, mappings } = fixture();
  const result = await handler(request({ offerId, attemptId }));
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { url: 'https://checkout.stripe.com/c/mock', sessionId: 'mock-session' });
  assert.equal(JSON.parse(calls[1].options.body).externalCustomerId, customerId);
  assert.deepEqual(mappings,[{sessionId:'mock-session',customerId,offerId}]);
});
test('catalog price/currency/inactive/duplicate mismatch stops before POST', async () => {
  for (const patch of [{ amountMinor: 1 }, { currency: 'AZN' }, { active: false }, { kind: 'monthly' }]) {
    const { client, calls } = fixture({ offers: fixtureOffers.map(o => o.offerId === offerId ? { ...o, ...patch } : o) });
    await assert.rejects(client.createCheckout({ offerId, customerId, attemptId }), /CATALOG_MISMATCH/);
    assert.equal(calls.length, 1);
  }
  const { client } = fixture({ offers: [...fixtureOffers, fixtureOffers.at(-1)] });
  await assert.rejects(client.createCheckout({ offerId, customerId, attemptId }), /CATALOG_MISMATCH/);
});
test('invalid checkout redirects and false success are rejected', async () => {
  for (const checkout of [{ checkoutUrl: 'https://checkout.stripe.com.evil.invalid/', sessionId: 's', paid: false }, { checkoutUrl: 'https://checkout.stripe.com/c/mock', sessionId: 's', paid: true }, { checkoutUrl: 'https://checkout.stripe.com/c/mock', paid: false }]) {
    const { client } = fixture({ checkout });
    await assert.rejects(client.createCheckout({ offerId, customerId, attemptId }));
  }
});
test('entitlement is read-only and scoped to authenticated customer', async () => {
  const { client, calls } = fixture();
  assert.deepEqual(await client.getEntitlement(customerId), { active: false });
  assert.equal(calls[0].options.headers['X-HS-Customer-Id'], customerId);
  await assert.rejects(client.getEntitlement('wrong'), /AUTH_REQUIRED/);
});
test('upstream rejection is sanitized and no API key is disclosed', async () => {
  const good = { offerId, attemptId };
  const { request } = fixture();
  const client = centralBillingClient({ appKey: 'synthetic-key-not-real-000000000000000', fetchImpl: async () => Response.json({ error: 'sensitive upstream data' }, { status: 403 }) });
  const handler = checkoutHandler({ enabled: true, authenticate: async () => customerId, getClient: () => client, recordCheckout: async () => true });
  const result = await handler(request(good));
  assert.equal(result.status, 503);
  assert.deepEqual(await result.json(), { error: 'CHECKOUT_DISABLED' });
});

test('candidate entry point cannot activate live checkout or use legacy Stripe fallback', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../supabase/functions/create-checkout/index.ts', import.meta.url), 'utf8');
  assert.match(source, /RELEASE_ACCEPTED = false/);
  assert.match(source, /enabled: RELEASE_ACCEPTED &&/);
  assert.doesNotMatch(source, /STRIPE_SECRET_KEY|checkout.sessions.create|price_1/);
});
test('public catalogue matches server amounts and uses all five locales', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/billing/catalog.ts', import.meta.url), 'utf8');
  assert.match(source, /freelanceMonthly: 10, freelanceAnnual: 95/);
  assert.match(source, /teamMonthly: 32, teamAnnual: 320, addon: 5/);
  for (const locale of ['az', 'en', 'tr', 'ru', 'de']) assert.match(source, new RegExp('\\b' + locale + ': \\{'));
  assert.doesNotMatch(source, /HS_BILLING_APP_KEY|AZN|₼/);
});

test('checkout must persist a local mapping before revealing a payment URL', async () => {
  const {request,client}=fixture();
  for (const recordCheckout of [undefined,async()=>false]) {
    const h=checkoutHandler({enabled:true,authenticate:async()=>customerId,getClient:()=>client,recordCheckout});
    assert.equal((await h(request({offerId,attemptId}))).status,503);
  }
});
