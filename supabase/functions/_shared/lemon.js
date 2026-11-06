// API shapes verified against the official lmsqueezy/lemonsqueezy.js source.
export function lemonConfig(env) {
  const key = env('LEMONSQUEEZY_API_KEY');
  const storeId = env('LEMONSQUEEZY_STORE_ID');
  const variantId = env('LEMONSQUEEZY_VARIANT_FREELANCE');
  if (!key || !/^\d+$/.test(storeId || '') || !/^\d+$/.test(variantId || '') ||
      env('LEMONSQUEEZY_TEST_MODE') !== 'true') throw new Error('LEMON_NOT_CONFIGURED');
  return { key, storeId, variantId, testMode: true };
}

export async function lemonRequest(config, path, options = {}, fetcher = fetch) {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('INVALID_API_PATH');
  const response = await fetcher(`https://api.lemonsqueezy.com/v1${path}`, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${config.key}`, Accept: 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json' },
  });
  if (!response.ok) throw new Error('LEMON_API_FAILED');
  return response.json();
}

export async function lemonList(config, path, fetcher = fetch) {
  const rows = [];
  for (let page = 1; page <= 100; page++) {
    const result = await lemonRequest(config, `${path}${path.includes('?') ? '&' : '?'}page[size]=100&page[number]=${page}`, {}, fetcher);
    if (!Array.isArray(result.data)) throw new Error('INVALID_API_RESPONSE');
    rows.push(...result.data);
    const current = result.meta?.page?.currentPage;
    const last = result.meta?.page?.lastPage;
    if (!Number.isInteger(current) || !Number.isInteger(last) || current !== page) throw new Error('INVALID_PAGINATION');
    if (current >= last) return rows;
  }
  throw new Error('TOO_MANY_PAGES'); // Never show a silently truncated revenue total.
}

export function trustedLemonUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.lemonsqueezy.com') || url.username || url.password) {
    throw new Error('INVALID_CHECKOUT_URL');
  }
  return url.toString();
}

export async function verifyLemonSignature(bytes, signature, secret) {
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature || '')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const digest = Uint8Array.from(signature.match(/../g), (byte) => parseInt(byte, 16));
  return crypto.subtle.verify('HMAC', key, digest, bytes);
}

export function assertLemonSubscription(subscription, config) {
  const a = subscription?.attributes;
  if (subscription?.type !== 'subscriptions' || !/^\d+$/.test(subscription.id || '') ||
      a?.test_mode !== true || String(a.store_id) !== config.storeId ||
      String(a.variant_id) !== config.variantId || a.first_subscription_item?.quantity !== 1) {
    throw new Error('UNEXPECTED_SUBSCRIPTION');
  }
  return a;
}

// No trial access at launch. A cancelled subscription keeps the already-paid period.
export function lemonSnapshot(subscription, invoices, config, now = new Date()) {
  const a = assertLemonSubscription(subscription, config);
  const latest = invoices.filter((row) => String(row.attributes?.subscription_id) === subscription.id &&
    String(row.attributes?.store_id) === config.storeId && row.attributes?.test_mode === true)
    .sort((x, y) => Date.parse(y.attributes.created_at) - Date.parse(x.attributes.created_at))[0]?.attributes;
  const paid = latest?.status === 'paid' && !latest.refunded && Number(latest.refunded_amount || 0) === 0;
  const start = paid ? new Date(latest.created_at) : null;
  const end = new Date(a.status === 'cancelled' ? a.ends_at : a.renews_at);
  const validPeriod = start && Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()) &&
    start <= now && end > now && end > start && end.getTime() - start.getTime() <= 32 * 86400000;
  const entitled = paid && validPeriod && ['active', 'cancelled'].includes(a.status);
  if (!Number.isFinite(Date.parse(a.updated_at))) throw new Error('INVALID_SUBSCRIPTION_DATE');
  return {
    subscription_id: subscription.id, customer_id: String(a.customer_id),
    provider_updated_at: new Date(Math.max(Date.parse(a.updated_at), ...invoices.map((i) => Date.parse(i.attributes?.updated_at) || 0))).toISOString(), plan: entitled ? 'freelance' : 'free',
    subscription_status: entitled ? 'active' : a.status,
    current_period_start: entitled ? start.toISOString() : null,
    current_period_end: entitled ? end.toISOString() : null,
    cancel_at_period_end: a.status === 'cancelled',
  };
}

export function checkoutPriceDetails(preview) {
  const rate = Number(preview?.currency_rate);
  if (preview?.currency?.toUpperCase() !== 'AZN' || preview?.subtotal !== 1900 ||
      !Number.isSafeInteger(preview?.subtotal_usd) || preview.subtotal_usd <= 0 ||
      !Number.isFinite(rate) || rate <= 0) throw new Error('INVALID_CHECKOUT_PRICE');
  // Provider preview is authoritative. Do not apply a hardcoded AZN/USD exchange rate.
  return { displayCurrency: 'AZN', displaySubtotal: 1900, processingCurrency: 'USD',
    processingSubtotal: preview.subtotal_usd, currencyRate: rate };
}
