import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { normalizeSubscriptionEvent, verifyHmacSha256Hex } from '../_shared/billing-events.js';

// SKELETON. Returns 501 until a provider adapter is written (parseProviderPayload) and
// BILLING_WEBHOOK_SECRET is set. It never trusts an unsigned request.
function parseProviderPayload(_raw: string): unknown {
  throw new Error('NOT_CONFIGURED');
}

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = Deno.env.get('BILLING_WEBHOOK_SECRET');
  if (!secret) return new Response('Billing webhook is not configured', { status: 501 });
  const raw = await req.text();
  const signature = req.headers.get('x-signature') ?? ''; // header name to be confirmed with the provider
  if (!(await verifyHmacSha256Hex(secret, raw, signature))) return new Response('Invalid signature', { status: 401 });
  let args;
  try { args = normalizeSubscriptionEvent(parseProviderPayload(raw)); }
  catch (e) {
    const msg = e instanceof Error ? e.message : '';
    return new Response(msg === 'NOT_CONFIGURED' ? 'Provider adapter is not implemented' : 'Invalid event', { status: msg === 'NOT_CONFIGURED' ? 501 : 400 });
  }
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('Server configuration is missing', { status: 500 });
  const admin = createClient(url, key);
  const { data, error } = await admin.rpc('apply_ordered_subscription_event', args);
  if (error) return new Response('Could not apply event', { status: 500 });
  return new Response(JSON.stringify({ applied: data === true }), { headers: { 'Content-Type': 'application/json' } });
});
