import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, isRejectedOrigin } from '../_shared/cors.ts';
import { createCheckoutPreview } from '../_shared/checkout-preview.mjs';

function publishableKey(): string | undefined {
  const raw = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  if (!raw) return Deno.env.get('SUPABASE_ANON_KEY');
  try {
    const keys = JSON.parse(raw);
    if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return;
    const key = Object.hasOwn(keys, 'default') ? keys.default : Object.values(keys).length === 1 ? Object.values(keys)[0] : undefined;
    return typeof key === 'string' && key ? key : undefined;
  } catch { return; }
}
const target = Deno.env.get('SUPABASE_URL') ?? '';
serve(createCheckoutPreview({
  enabled: /^https:\/\/ipozahulbphrgvzoikss\.supabase\.co\/?$/.test(target),
  corsHeaders,
  isRejectedOrigin,
  getUser: async (authorization: string) => {
    const url = Deno.env.get('SUPABASE_URL');
    const key = publishableKey();
    if (!url || !key) return null;
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: authorization } } });
    const { data, error } = await client.auth.getUser();
    return error ? null : data.user;
  },
}));
