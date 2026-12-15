import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';

// DEPRECATED — not the current billing provider.
//
// ZANG's target billing is HS Simple Billing v1.2 via GERCON GmbH (see docs/BILLING.md,
// skills/billing-gercon.md, supabase/functions/billing-webhook/ for the provider-neutral
// replacement). create-checkout/index.ts no longer creates new Stripe sessions, so no new
// subscriber should reach this webhook going forward.
//
// This handler is intentionally left functional (not short-circuited) so that any customer
// who already has a live Stripe subscription from before the GERCON migration keeps getting
// correct renewal/cancellation updates (`checkout.session.completed`,
// `customer.subscription.deleted`) instead of silently drifting out of sync with Stripe.
// Do not point any new checkout flow at this function, and do not use it as a reference for
// new billing code — see billing-webhook/index.ts and _shared/billing-events.js instead.
// This is server-to-server (Stripe calls it directly, never a browser), so it does not use
// the shared CORS allow-list in _shared/cors.ts and does not need to.
serve(async (req) => {
  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!stripeKey || !webhookSecret) {
    return new Response('Stripe secrets missing', { status: 500 });
  }

  const stripe = new Stripe(stripeKey, {
    apiVersion: '2023-10-16',
    httpClient: Stripe.createFetchHttpClient(),
  });

  const body = await req.text();
  const sig = req.headers.get('stripe-signature');
  if (!sig) return new Response('No signature', { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err: any) {
    return new Response(`Webhook Error: ${err.message}`, { status: 400 });
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.metadata?.supabase_user_id;
    const plan = session.metadata?.plan || 'freelance';
    if (userId) {
      await admin.from('profiles').upsert({
        id: userId,
        plan,
        stripe_customer_id: typeof session.customer === 'string' ? session.customer : null,
        updated_at: new Date().toISOString(),
      });
    }
  }

  if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription;
    const userId = sub.metadata?.supabase_user_id;
    if (userId) {
      await admin.from('profiles').update({
        plan: 'free',
        updated_at: new Date().toISOString(),
      }).eq('id', userId);
    }
  }

  return new Response(JSON.stringify({ received: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
