import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isValidPayProId } from '../_shared/paypro-ids.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const checkoutBase = Deno.env.get('PAYPRO_CHECKOUT_BASE_URL');
    if (!supabaseUrl || !anonKey || !checkoutBase) {
      return new Response(JSON.stringify({ error: 'Checkout is not configured' }), {
        status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

    const body = await req.json().catch(() => ({}));
    const plan = body?.plan ?? 'freelance';
    if (plan !== 'freelance' && plan !== 'team') {
      return new Response(JSON.stringify({ error: 'Unsupported plan' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const productId = Deno.env.get(plan === 'freelance' ? 'PAYPRO_PRODUCT_ID_FREELANCE' : 'PAYPRO_PRODUCT_ID_TEAM');
    if (!productId || !isValidPayProId(productId)) {
      return new Response(JSON.stringify({ error: 'Selected plan is not configured' }), {
        status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const url = new URL(checkoutBase);
    url.searchParams.set('products[1][ID]', productId);
    url.searchParams.set('x-user-id', user.id);
    url.searchParams.set('email', user.email ?? '');
    return new Response(JSON.stringify({ url: url.toString() }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Unable to create checkout link' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
