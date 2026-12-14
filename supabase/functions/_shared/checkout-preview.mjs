export const CHECKOUT_OFFERS = Object.freeze([
  'zang-freelance-monthly',
  'zang-freelance-annual',
  'zang-team-monthly',
  'zang-team-annual',
  'zang-addon-5h',
]);

export function createCheckoutPreview({ enabled, getUser, corsHeaders, isRejectedOrigin }) {
  return async (request) => {
    const origin = request.headers.get('origin');
    if (isRejectedOrigin(origin)) return new Response(null, { status: 403 });
    const headers = { ...corsHeaders(origin), 'Cache-Control': 'no-store' };
    const json = (body, status = 200) => Response.json(body, { status, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (!enabled) return json({ error: 'checkout_unavailable' }, 503);

    const authorization = request.headers.get('authorization');
    if (!authorization || !/^Bearer\s+\S+$/i.test(authorization)) return json({ error: 'unauthorized' }, 401);
    const user = await getUser(authorization).catch(() => null);
    if (!user || user.is_anonymous) return json({ error: 'unauthorized' }, 401);

    let body;
    try { body = JSON.parse(await request.text()); } catch { return json({ error: 'invalid_offer' }, 400); }
    if (!body || !CHECKOUT_OFFERS.includes(body.offerId) || Object.keys(body).length !== 1) {
      return json({ error: 'invalid_offer' }, 400);
    }
    const query = new URLSearchParams({ previewOffer: body.offerId });
    return json({ mode: 'preview', checkoutUrl: '/billing/return?' + query });
  };
}
