import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { parsePayProIpn, verifyPayProSignature } from '../_shared/paypro-global.js';
import { isValidPayProId } from '../_shared/paypro-ids.js';

async function fetchVerifiedOrder(orderId, vendorAccountId, apiSecretKey) {
  const response = await fetch('https://store.payproglobal.com/api/Orders/GetOrderDetails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId: Number(orderId), dateFormat: 'a', vendorAccountId: Number(vendorAccountId), apiSecretKey }),
  });
  if (!response.ok) throw new Error('PAYPRO_API_FAILED');
  const payload = await response.json();
  if (payload?.isSuccess !== true || String(payload?.response?.orderId) !== String(orderId)) {
    throw new Error('PAYPRO_ORDER_NOT_VERIFIED');
  }
  return payload.response;
}

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const validationKey = Deno.env.get('PAYPRO_VALIDATION_KEY');
  const vendorAccountId = Deno.env.get('PAYPRO_VENDOR_ACCOUNT_ID');
  const apiSecretKey = Deno.env.get('PAYPRO_API_SECRET_KEY');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!validationKey || !vendorAccountId || !apiSecretKey || !supabaseUrl || !serviceRoleKey) {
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
  if (!isValidPayProId(fields.ORDER_ID)) return new Response('Invalid order ID', { status: 400 });

  let verifiedOrder;
  let args;
  try {
    verifiedOrder = await fetchVerifiedOrder(fields.ORDER_ID, vendorAccountId, apiSecretKey);
    if (verifiedOrder.isTestMode === true) return new Response('Test orders are not accepted by production', { status: 202 });
    if (String(verifiedOrder.customer?.email ?? '').toLowerCase() !== String(fields.CUSTOMER_EMAIL ?? '').toLowerCase()) {
      return new Response('Order identity mismatch', { status: 401 });
    }
    args = parsePayProIpn(fields, {
      freelance: Deno.env.get('PAYPRO_PRODUCT_ID_FREELANCE'),
      team: Deno.env.get('PAYPRO_PRODUCT_ID_TEAM'),
    }, verifiedOrder);
  } catch {
    return new Response('PayPro order could not be independently verified', { status: 422 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc('apply_subscription_event', args);
  if (error) return new Response('Could not apply payment event', { status: 500 });
  return new Response(JSON.stringify({ received: true, applied: data === true }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  });
});
