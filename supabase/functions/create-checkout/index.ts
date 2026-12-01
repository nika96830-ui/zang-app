import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';

import { stripeConfiguration } from '../_shared/stripe-config.js';
import { corsFor } from '../_shared/cors.js';

serve(async (request) => {
  const config = stripeConfiguration((name) => Deno.env.get(name));
  if (!config) return Response.json({ error: 'BILLING_UNAVAILABLE' }, { status: 503 });
  const cors = corsFor(request, config.origin);
  const json = (body: object, status = 200) => Response.json(body, { status, headers: cors.headers });
  if (request.headers.get('Origin') !== config.origin) return json({ error: 'ORIGIN_NOT_ALLOWED' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors.headers });
  if (request.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const token = request.headers.get('Authorization');
  if (!token || !/^Bearer\s+\S+$/i.test(token)) return json({ error: 'UNAUTHORIZED' }, 401);
  try {
    const url = Deno.env.get('SUPABASE_URL');
    const keys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
    const key = keys ? JSON.parse(keys).default : Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || !key) return json({ error: 'BILLING_UNAVAILABLE' }, 503);
    const db = createClient(url, key, { global: { headers: { Authorization: token } } });
    const { data: { user }, error } = await db.auth.getUser();
    if (error || !user) return json({ error: 'UNAUTHORIZED' }, 401);
    const body = await request.json().catch(() => null);
    if (body?.plan !== 'freelance') return json({ error: 'INVALID_PLAN' }, 400);
    const stripe = new Stripe(config.key, {
      apiVersion: '2023-10-16', httpClient: Stripe.createFetchHttpClient(),
    });
    const metadata = { zang_user_id: user.id };
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      client_reference_id: user.id,
      customer_email: user.email,
      line_items: [{ price: config.price, quantity: 1 }],
      success_url: config.origin + '/settings?checkout=returned',
      cancel_url: config.origin + '/settings?checkout=cancelled',
      subscription_data: { metadata },
    }, { idempotencyKey: 'zang-sandbox:' + user.id + ':' + Math.floor(Date.now() / 3600000) });
    if (session.livemode || !session.url) return json({ error: 'BILLING_UNAVAILABLE' }, 503);
    return json({ url: session.url });
  } catch {
    return json({ error: 'BILLING_UNAVAILABLE' }, 503);
  }
});
