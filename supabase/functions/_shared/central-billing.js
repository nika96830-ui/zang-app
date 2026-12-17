// ZANG-owned server-only adapter. Implements the documented v1.2 candidate
// contract. Catalogue verified; checkout is still gated pending end-to-end acceptance.
const CENTRAL = 'https://hs-simple-control.vercel.app/v1/apps/zang';
export const ZANG_ORIGIN = 'https://zang.phoyenix.com';
export const RETURN_PATH = '/billing/return';
export const OFFERS = Object.freeze({
  'zang-freelance-monthly': Object.freeze({ amountMinor: 1000, kind: 'monthly' }),
  'zang-freelance-annual': Object.freeze({ amountMinor: 9500, kind: 'annual' }),
  'zang-team-monthly': Object.freeze({ amountMinor: 3200, kind: 'monthly' }),
  'zang-team-annual': Object.freeze({ amountMinor: 32000, kind: 'annual' }),
  'zang-addon-5h': Object.freeze({ amountMinor: 500, kind: 'one_time' }),
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validOffer = id => typeof id === 'string' && Object.hasOwn(OFFERS, id);
class BillingError extends Error {
  constructor(code, status) { super(code); this.status = status; }
}
function validateCustomer(id) {
  if (typeof id !== 'string' || !UUID.test(id)) throw new BillingError('AUTH_REQUIRED', 401);
}
function validateCheckoutUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin === 'https://checkout.stripe.com' && !url.username && !url.password) return url.href;
  } catch { /* invalid URL */ }
  throw new BillingError('INVALID_CHECKOUT_URL', 502);
}
export function centralBillingClient({ appKey, fetchImpl = globalThis.fetch }) {
  if (typeof appKey !== 'string' || appKey.length < 32) throw new BillingError('BILLING_NOT_CONFIGURED', 503);
  async function request(path, { body, customerId } = {}) {
    let response;
    try {
      response = await fetchImpl(CENTRAL + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + appKey, Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(customerId ? { 'X-HS-Customer-Id': customerId } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
      });
    } catch { throw new BillingError('CENTRAL_UNAVAILABLE', 502); }
    // Never expose raw upstream errors, responses or credentials to the browser.
    if (!response.ok) {
      throw new BillingError(response.status === 403 ? 'CHECKOUT_DISABLED' : 'CENTRAL_UNAVAILABLE',
        response.status === 403 ? 503 : 502);
    }
    try { return await response.json(); }
    catch { throw new BillingError('INVALID_CENTRAL_RESPONSE', 502); }
  }
  return {
    listOffers: () => request('/offers'),
    async createCheckout({ offerId, customerId, attemptId }) {
      validateCustomer(customerId);
      if (!validOffer(offerId) || typeof attemptId !== 'string' || !UUID.test(attemptId)) {
        throw new BillingError('INVALID_CHECKOUT_REQUEST', 400);
      }
      const catalog = await request('/offers');
      const offer = Array.isArray(catalog?.offers)
        ? catalog.offers.filter(o => o?.offerId === offerId)
        : [];
      const expected = OFFERS[offerId];
      if (offer.length !== 1 || offer[0].active !== true || offer[0].currency !== 'EUR'
        || offer[0].amountMinor !== expected.amountMinor || offer[0].kind !== expected.kind) {
        throw new BillingError('CATALOG_MISMATCH', 503);
      }
      const bytes = new TextEncoder().encode(['zang', customerId, offerId, attemptId].join(':'));
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      const idempotencyKey = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
      const result = await request('/checkout-sessions', { body: {
        offerId, externalCustomerId: customerId, idempotencyKey, returnPath: RETURN_PATH,
      }});
      if (result?.paid !== false || typeof result.sessionId !== 'string' || !result.sessionId) {
        throw new BillingError('INVALID_CENTRAL_RESPONSE', 502);
      }
      return { url: validateCheckoutUrl(result.checkoutUrl), sessionId: result.sessionId };
    },
    // Read-only diagnostic. Do not convert this unverified response to local
    // profile/credit writes; signed event and add-on contract are still pending.
    async getEntitlement(customerId) {
      validateCustomer(customerId);
      return request('/entitlements/me', { customerId });
    },
  };
}
export function checkoutHandler({ enabled = false, authenticate, getClient, recordCheckout }) {
  return async req => {
    const origin = req.headers.get('Origin');
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      ...(origin === ZANG_ORIGIN ? { 'Access-Control-Allow-Origin': origin } : {}) };
    const json = (body, status) => new Response(JSON.stringify(body), { status, headers });
    if (origin && origin !== ZANG_ORIGIN) return json({ error: 'ORIGIN_NOT_ALLOWED' }, 403);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
    // No legacy Stripe fallback or paid operation before explicit acceptance.
    if (!enabled) return json({ error: 'CHECKOUT_DISABLED' }, 503);
    try {
      const auth = req.headers.get('Authorization');
      if (!auth || !/^Bearer [^\s]+$/i.test(auth)) throw new BillingError('AUTH_REQUIRED', 401);
      const customerId = await authenticate(auth);
      validateCustomer(customerId);
      let input;
      try { input = await req.json(); } catch { throw new BillingError('INVALID_CHECKOUT_REQUEST', 400); }
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).some(k => !['offerId', 'attemptId'].includes(k)) ||
        !validOffer(input.offerId) || typeof input.attemptId !== 'string' || !UUID.test(input.attemptId)) {
        throw new BillingError('INVALID_CHECKOUT_REQUEST', 400);
      }
      if (typeof recordCheckout !== 'function') throw new BillingError('BILLING_NOT_CONFIGURED', 503);
      const checkout = await getClient().createCheckout({ offerId: input.offerId, attemptId: input.attemptId, customerId });
      // Persist local user/offer mapping before returning any payment URL; callbacks
      // that race checkout registration receive retryable non-2xx.
      if (await recordCheckout({ sessionId: checkout.sessionId, customerId, offerId: input.offerId }) !== true) {
        throw new BillingError('CHECKOUT_MAPPING_UNAVAILABLE', 503);
      }
      return json(checkout, 200);
    } catch (error) {
      if (error instanceof BillingError) return json({ error: error.message }, error.status);
      return json({ error: 'BILLING_UNAVAILABLE' }, 502);
    }
  };
}
