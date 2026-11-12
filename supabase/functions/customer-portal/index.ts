import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { serverClient, loadLemonRuntime, publicRuntimeKey } from '../_shared/lemon-runtime.ts';
import { corsHeaders, jsonResponse } from '../_shared/http.ts';
import { lemonConfig, lemonRequest, trustedLemonUrl, assertLemonSubscription } from '../_shared/lemon.js';

serve(async (req) => {
  const cors = corsHeaders(req.headers.get('origin'));
  if (!cors) return jsonResponse({ error: 'Origin not allowed' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, cors);
  try {
    const config = (await loadLemonRuntime(serverClient())).config;
    const client = createClient(Deno.env.get('SUPABASE_URL')!, publicRuntimeKey(),
      { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return jsonResponse({ error: 'Unauthorized' }, 401, cors);
    const { data: profile, error } = await client.from('profiles')
      .select('lemon_subscription_id').eq('id', user.id).single();
    if (error || !/^\d+$/.test(profile?.lemon_subscription_id || '')) {
      return jsonResponse({ error: 'Subscription not found' }, 404, cors);
    }
    const { data: subscription } = await lemonRequest(config, `/subscriptions/${profile.lemon_subscription_id}`);
    const attributes = assertLemonSubscription(subscription, config);
    return jsonResponse({ url: trustedLemonUrl(attributes.urls.customer_portal) }, 200, cors);
  } catch {
    return jsonResponse({ error: 'Subscription management is unavailable' }, 503, cors);
  }
});
