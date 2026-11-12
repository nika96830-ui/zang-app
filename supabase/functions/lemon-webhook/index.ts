import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { serverClient, loadLemonRuntime } from '../_shared/lemon-runtime.ts';
import { jsonResponse } from '../_shared/http.ts';
import { lemonConfig, lemonRequest, lemonList, verifyLemonSignature, lemonSnapshot } from '../_shared/lemon.js';

serve(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);
  let config, secret, admin;
  try {
    admin = serverClient();
    const runtime = await loadLemonRuntime(admin);
    config = runtime.config;
    secret = runtime.webhookSecret;
  } catch { return jsonResponse({ error: 'Webhook is not configured' }, 503); }
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > 1024 * 1024) return jsonResponse({ error: 'Body too large' }, 413);
  if (!await verifyLemonSignature(bytes, req.headers.get('X-Signature'), secret)) {
    return jsonResponse({ error: 'Invalid signature' }, 400);
  }
  try {
    const event = JSON.parse(new TextDecoder().decode(bytes));
    if (event.meta?.test_mode !== true || event.data?.attributes?.test_mode !== true) {
      return jsonResponse({ error: 'Only test events are accepted' }, 400);
    }
    const eventName = event.meta?.event_name;
    const subscriptionEvent = typeof eventName === 'string' &&
      ['subscription_created', 'subscription_updated', 'subscription_cancelled', 'subscription_resumed',
        'subscription_expired', 'subscription_paused', 'subscription_unpaused'].includes(eventName);
    const paymentEvent = typeof eventName === 'string' &&
      ['subscription_payment_success', 'subscription_payment_failed', 'subscription_payment_recovered',
        'subscription_payment_refunded'].includes(eventName);
    if (!subscriptionEvent && !paymentEvent) return jsonResponse({ received: true, ignored: true });
    if (event.data?.type !== (subscriptionEvent ? 'subscriptions' : 'subscription-invoices')) {
      return jsonResponse({ error: 'Unexpected resource' }, 400);
    }
    const subscriptionId = String(subscriptionEvent ? event.data.id : event.data.attributes.subscription_id);
    if (!/^\d+$/.test(subscriptionId)) return jsonResponse({ error: 'Invalid subscription' }, 400);
    // Read current provider state: delayed events must never restore a cancelled/expired subscription.
    const { data: subscription } = await lemonRequest(config, `/subscriptions/${subscriptionId}`);
    const invoices = await lemonList(config, `/subscription-invoices?filter[subscription_id]=${subscriptionId}`);
    const snapshot = lemonSnapshot(subscription, invoices, config);
    const { data: linked, error: linkError } = await admin.from('profiles').select('id')
      .eq('lemon_subscription_id', subscriptionId).maybeSingle();
    if (linkError) throw new Error('LINK_FAILED');
    let userId = linked?.id;
    if (!userId) {
      const intentId = event.meta?.custom_data?.checkout_intent;
      if (typeof intentId !== 'string' || !/^[a-f0-9-]{36}$/i.test(intentId)) throw new Error('MISSING_CHECKOUT_REFERENCE');
      const { data: intent, error: intentError } = await admin.from('lemon_checkout_intents')
        .select('user_id, created_at, expires_at, subscription_id').eq('id', intentId).single();
      const created = Date.parse(subscription.attributes.created_at);
      if (intentError || !intent || !Number.isFinite(created) || created < Date.parse(intent.created_at) - 60_000 ||
          created > Date.parse(intent.expires_at) || (intent.subscription_id && intent.subscription_id !== subscriptionId)) {
        throw new Error('INVALID_CHECKOUT_REFERENCE');
      }
      userId = intent.user_id;
    }
    const claimedUserId = event.meta?.custom_data?.user_id;
    if (claimedUserId !== undefined && claimedUserId !== userId) throw new Error('USER_REFERENCE_MISMATCH');
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const eventId = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    const { error } = await admin.rpc('apply_lemon_subscription', {
      p_user_id: userId, p_event_id: eventId, p_event_type: eventName,
      p_intent_id: linked ? null : event.meta.custom_data.checkout_intent,
      p_state: snapshot,
    });
    if (error) throw new Error('SYNC_FAILED');
    return jsonResponse({ received: true });
  } catch {
    console.error('Lemon webhook could not be synchronized');
    return jsonResponse({ error: 'Webhook processing failed' }, 500);
  }
});
