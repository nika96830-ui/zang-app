export function stripeConfiguration(get) {
  // This integration stays in sandbox until the billing lifecycle is verified.
  if (get('ZANG_STRIPE_SANDBOX_ENABLED') !== 'true') return null;
  const key = get('ZANG_STRIPE_SANDBOX_KEY');
  const price = get('ZANG_STRIPE_SANDBOX_FREELANCE_PRICE');
  const configuredOrigin = get('ZANG_STRIPE_SANDBOX_ORIGIN');
  if (!/^(?:sk|rk)_test_/.test(key ?? '') || !/^price_[A-Za-z0-9]+$/.test(price ?? '') || !configuredOrigin) return null;
  try {
    const origin = new URL(configuredOrigin);
    if (origin.protocol !== 'https:' || configuredOrigin !== origin.origin ||
        ['zang.phoyenix.com', 'seyra-chi.vercel.app'].includes(origin.hostname)) return null;
    return { key, price, origin: origin.origin };
  } catch {
    return null;
  }
}
