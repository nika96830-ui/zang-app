import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { appBaseUrl, corsHeaders, jsonResponse } from "../_shared/http.ts";

const plans = {
  freelance: "STRIPE_TEST_PRICE_FREELANCE",
} as const;

type Plan = keyof typeof plans;

serve(async (req) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (!cors) return jsonResponse({ error: "Origin not allowed" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405, cors);

  try {
    const stripeKey = Deno.env.get("STRIPE_TEST_SECRET_KEY");
    if (!stripeKey?.startsWith("sk_test_")) {
      return jsonResponse({ error: "Test-mode Stripe is not configured" }, 503, cors);
    }
    const baseUrl = appBaseUrl();
    if (!baseUrl) return jsonResponse({ error: "App URL is not configured" }, 503, cors);

    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Unauthorized" }, 401, cors);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !anonKey) {
      return jsonResponse({ error: "Authentication is not configured" }, 503, cors);
    }
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return jsonResponse({ error: "Unauthorized" }, 401, cors);

    const body = await req.json().catch(() => null);
    const plan = body?.plan as Plan;
    if (plan !== "freelance") return jsonResponse({ error: "Choose a valid launch plan" }, 400, cors);
    const quantity = 1;

    const priceId = Deno.env.get(plans[plan]);
    if (!priceId?.startsWith("price_")) {
      return jsonResponse({ error: "Test-mode plan prices are not configured" }, 503, cors);
    }

    const { data: profile, error: profileError } = await userClient
      .from("profiles")
      .select("stripe_customer_id, subscription_status")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw new Error("Could not load subscription status");
    if (profile?.subscription_status === "active" || profile?.subscription_status === "trialing") {
      return jsonResponse({ error: "An active subscription already exists" }, 409, cors);
    }

    const stripe = new Stripe(stripeKey, {
      apiVersion: "2023-10-16",
      httpClient: Stripe.createFetchHttpClient(),
    });
    const successUrl = new URL("/settings?checkout=success", baseUrl).toString();
    const cancelUrl = new URL("/settings?checkout=canceled", baseUrl).toString();
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      ...(profile?.stripe_customer_id
        ? { customer: profile.stripe_customer_id }
        : { customer_email: user.email }),
      line_items: [{ price: priceId, quantity }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      client_reference_id: user.id,
      metadata: { supabase_user_id: user.id, plan, quantity: String(quantity) },
      subscription_data: {
        metadata: { supabase_user_id: user.id, plan, quantity: String(quantity) },
      },
    });

    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return jsonResponse({ url: session.url }, 200, cors);
  } catch (error) {
    console.error("Checkout session creation failed", error);
    return jsonResponse({ error: "Could not start checkout" }, 500, cors);
  }
});
