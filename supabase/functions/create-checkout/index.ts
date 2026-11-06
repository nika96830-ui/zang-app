import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { serverClient, loadLemonRuntime, publicRuntimeKey } from '../_shared/lemon-runtime.ts';
import { appBaseUrl, corsHeaders, jsonResponse } from '../_shared/http.ts';
import { lemonConfig, lemonRequest, trustedLemonUrl, checkoutPriceDetails } from '../_shared/lemon.js';

serve(async (req) => {
  const cors = corsHeaders(req.headers.get('origin'));
  if (!cors) return jsonResponse({ error: 'Origin not allowed' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, cors);
  try {
    let config;
    try { config = (await loadLemonRuntime(serverClient())).config; }
    catch { return jsonResponse({ error: 'Lemon Squeezy test payments are not configured' }, 503, cors); }
    const base = appBaseUrl();
    if (!base) return jsonResponse({ error: 'App URL is not configured' }, 503, cors);
    const url = Deno.env.get('SUPABASE_URL');
    const anon = publicRuntimeKey();
    if (!url || !anon) return jsonResponse({ error: 'Payments are not configured' }, 503, cors);
    const authorization = req.headers.get('Authorization') || '';
    if (!authorization.startsWith('Bearer ')) return jsonResponse({ error: 'Unauthorized' }, 401, cors);
    const client = createClient(url, anon, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return jsonResponse({ error: 'Unauthorized' }, 401, cors);
    const body = await req.json().catch(() => null);
    if (body?.plan !== 'freelance' || (body.quantity !== undefined && body.quantity !== 1)) {
      return jsonResponse({ error: 'Choose the Freelance plan for one user' }, 400, cors);
    }
    const { data: profile, error } = await client.from('profiles')
      .select('subscription_status, current_period_end').eq('id', user.id).maybeSingle();
    if (error) throw new Error('PROFILE_UNAVAILABLE');
    if (['active', 'trialing', 'past_due', 'unpaid', 'paused', 'cancelled'].includes(profile?.subscription_status || '') &&
        (!profile?.current_period_end || Date.parse(profile.current_period_end) > Date.now() ||
          ['past_due', 'unpaid', 'paused'].includes(profile.subscription_status))) {
      return jsonResponse({ error: 'Manage your existing subscription before purchasing again' }, 409, cors);
    }
    // Verify the configured variant is a fixed-price monthly subscription, not Team or a one-off product.
    const variant = await lemonRequest(config, `/variants/${config.variantId}`);
    const a = variant.data?.attributes;
    if (!a?.is_subscription || a.interval !== 'month' || a.interval_count !== 1 || a.pay_what_you_want) {
      return jsonResponse({ error: 'A fixed monthly subscription must be configured' }, 503, cors);
    }
    const intentId = crypto.randomUUID();
    const expires = new Date(Date.now() + 30 * 60_000).toISOString();
    const admin = serverClient();
    const { error: intentError } = await admin.from('lemon_checkout_intents').insert({
      id: intentId, user_id: user.id, expires_at: expires,
    });
    if (intentError) throw new Error('INTENT_FAILED');
    const result = await lemonRequest(config, '/checkouts', {
      method: 'POST', body: JSON.stringify({ data: {
        type: 'checkouts', attributes: {
          test_mode: true, expires_at: expires, preview: true,
          product_options: { enabled_variants: [Number(config.variantId)],
            redirect_url: new URL('/settings?checkout=success', base).toString() },
          checkout_options: { skip_trial: true, discount: false },
          checkout_data: { email: user.email, custom: { checkout_intent: intentId, user_id: user.id },
            variant_quantities: [{ variant_id: Number(config.variantId), quantity: 1 }] },
        }, relationships: {
          store: { data: { type: 'stores', id: config.storeId } },
          variant: { data: { type: 'variants', id: config.variantId } },
        },
      } }),
    });
    // Keep the previously agreed 19 AZN price. Do not silently switch currencies or amounts.
    const checkout = result.data?.attributes;
    if (checkout?.test_mode !== true) throw new Error('UNEXPECTED_CHECKOUT_MODE');
    const price = checkoutPriceDetails(checkout.preview);
    console.info('Lemon checkout price preview', { ...price, testMode: true });
    return jsonResponse({ url: trustedLemonUrl(checkout.url), price }, 200, cors);
  } catch {
    console.error('Lemon checkout failed');
    return jsonResponse({ error: 'Could not start checkout' }, 502, cors);
  }
});
