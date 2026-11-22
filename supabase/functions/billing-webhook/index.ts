import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { parsePayProIpn, verifyPayProSignature } from '../_shared/paypro-global.js';

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const validationKey = Deno.env.get('PAYPRO_VALIDATION_KEY');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!validationKey || !supabaseUrl || !serviceRoleKey) {
    return new Response('Payment webhook is not configured', { status: 503 });
  }

  let fields;
  try {
    fields = Object.fromEntries(new URLSearchParams(await req.text()).entries());
  } catch {
    return new Response('Invalid webhook payload', { status: 400 });
  }
  if (!(await verifyPayProSignature(fields, validationKey))) {
    return new Response('Invalid PayPro signature', { status: 401 });
  }
  if (fields.TEST_MODE !== '0') {
    return new Response('Test orders are not accepted by production', { status: 202 });
  }

  let args;
  try {
    args = parsePayProIpn(fields, {
      freelance: Deno.env.get('PAYPRO_PRODUCT_ID_FREELANCE'),
      team: Deno.env.get('PAYPRO_PRODUCT_ID_TEAM'),
    });
  } catch {
    return new Response('Unsupported or incomplete PayPro event', { status: 422 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc('apply_subscription_event', args);
  if (error) return new Response('Could not apply payment event', { status: 500 });
  return new Response(JSON.stringify({ received: true, applied: data === true }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  });
});
