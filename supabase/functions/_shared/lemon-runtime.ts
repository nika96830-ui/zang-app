import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { lemonConfig } from './lemon.js';

export function serverClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  let key: string | undefined;
  if (raw) {
    const keys = JSON.parse(raw);
    if (!keys || typeof keys !== 'object' || Array.isArray(keys)) throw new Error('SERVER_KEYS_INVALID');
    key = keys.default || (Object.values(keys).length === 1 ? Object.values(keys)[0] : undefined);
  } else key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || typeof key !== 'string' || !key) throw new Error('SERVER_CONFIG_MISSING');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Vault fallback avoids bundling any merchant secret in deployed source files.
export async function loadLemonRuntime(admin: ReturnType<typeof serverClient>) {
  if (Deno.env.get('LEMONSQUEEZY_API_KEY') && Deno.env.get('LEMONSQUEEZY_WEBHOOK_SECRET')) {
    return { config: lemonConfig((name: string) => Deno.env.get(name)),
      webhookSecret: Deno.env.get('LEMONSQUEEZY_WEBHOOK_SECRET')! };
  }
  const { data, error } = await admin.rpc('get_lemon_test_config');
  if (error || !data || typeof data.webhook_secret !== 'string') throw new Error('LEMON_VAULT_UNAVAILABLE');
  const config = lemonConfig((name: string) => ({
    LEMONSQUEEZY_API_KEY: data.api_key,
    LEMONSQUEEZY_STORE_ID: data.store_id,
    LEMONSQUEEZY_VARIANT_FREELANCE: data.variant_id,
    LEMONSQUEEZY_TEST_MODE: data.test_mode === true ? 'true' : 'false',
  }[name]));
  return { config, webhookSecret: data.webhook_secret };
}

export function publicRuntimeKey(): string {
  const raw = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  const keys = raw ? JSON.parse(raw) : null;
  const key = keys ? keys.default || (Object.values(keys).length === 1 ? Object.values(keys)[0] : undefined) : Deno.env.get('SUPABASE_ANON_KEY');
  if (typeof key !== 'string' || !key) throw new Error('PUBLIC_KEY_MISSING');
  return key;
}
