import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { jsonResponse } from "../_shared/http.ts";

const validPlans = new Set(["freelance", "team"]);
const entitlementStatuses = new Set(["active", "trialing"]);

function stripeId(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

async function syncSubscription(
  admin: any,
  subscription: Stripe.Subscription,
  fallbackUserId?: string | null,
) {
  const userId = subscription.metadata?.supabase_user_id || fallbackUserId;
  if (!userId) throw new Error("Subscription is missing its user reference");

  const metadataPlan = subscription.metadata?.plan;
  const plan = validPlans.has(metadataPlan)
    ? metadataPlan
    : "free";
  const isEnded = subscription.status === "canceled" || subscription.status === "incomplete_expired";
  const row = {
    id: userId,
    plan: isEnded ? "free" : plan,
    stripe_customer_id: stripeId(subscription.customer),
    stripe_subscription_id: subscription.id,
    subscription_status: subscription.status,
    current_period_start: subscription.current_period_start
      ? new Date(subscription.current_period_start * 1000).toISOString()
      : null,
    current_period_end: subscription.current_period_end
      ? new Date(subscription.current_period_end * 1000).toISOString()
      : null,
    cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("profiles").upsert(row, { onConflict: "id" });
  if (error) throw new Error("Could not update subscription access");
}

function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const subscription = (invoice as Stripe.Invoice & {
    subscription?: string | { id: string } | null;
  }).subscription;
  return stripeId(subscription);
}

serve(async (req) => {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const stripeKey = Deno.env.get("STRIPE_TEST_SECRET_KEY");
  const webhookSecret = Deno.env.get("STRIPE_TEST_WEBHOOK_SECRET");
  if (!stripeKey?.startsWith("sk_test_") || !webhookSecret) {
    return jsonResponse({ error: "Test-mode Stripe webhook is not configured" }, 503);
  }
  const signature = req.headers.get("stripe-signature");
  if (!signature) return jsonResponse({ error: "Missing Stripe signature" }, 400);

  const stripe = new Stripe(stripeKey, {
    apiVersion: "2023-10-16",
    httpClient: Stripe.createFetchHttpClient(),
  });
  let event: Stripe.Event;
  try {
    const rawBody = new Uint8Array(await req.arrayBuffer());
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return jsonResponse({ error: "Invalid Stripe webhook signature" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Webhook storage is not configured" }, 503);
  }
  const admin = createClient(supabaseUrl, serviceRoleKey);

  try {
    const { data: existing, error: lookupError } = await admin
      .from("stripe_webhook_events")
      .select("event_id")
      .eq("event_id", event.id)
      .maybeSingle();
    if (lookupError) throw new Error("Could not check webhook idempotency");
    if (existing) return jsonResponse({ received: true, duplicate: true });

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const subscriptionId = stripeId(session.subscription);
      if (session.mode === "subscription" && subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        await syncSubscription(admin, subscription, session.client_reference_id);
      }
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      await syncSubscription(admin, event.data.object as Stripe.Subscription);
    } else if (
      event.type === "invoice.payment_succeeded" ||
      event.type === "invoice.payment_failed"
    ) {
      const subscriptionId = invoiceSubscriptionId(event.data.object as Stripe.Invoice);
      if (subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        await syncSubscription(admin, subscription);
      }
    }

    const { error: insertError } = await admin.from("stripe_webhook_events").insert({
      event_id: event.id,
      event_type: event.type,
      processed_at: new Date().toISOString(),
    });
    if (insertError && insertError.code !== "23505") {
      throw new Error("Could not record processed webhook");
    }
    return jsonResponse({ received: true });
  } catch (error) {
    console.error("Stripe webhook processing failed", { type: event.type });
    return jsonResponse({ error: "Webhook processing failed" }, 500);
  }
});
