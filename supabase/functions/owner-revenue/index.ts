import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { corsHeaders, jsonResponse } from "../_shared/http.ts";
import { computeRevenueMetrics } from "../_shared/revenue-metrics.js";

async function listAllPages(fetchPage: (startingAfter?: string) => Promise<any>) {
  const rows: any[] = [];
  let startingAfter: string | undefined;
  for (let pageNumber = 0; pageNumber < 100; pageNumber += 1) {
    const page = await fetchPage(startingAfter);
    rows.push(...page.data);
    if (!page.has_more || page.data.length === 0) break;
    startingAfter = page.data[page.data.length - 1].id;
  }
  return rows;
}

serve(async (req) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (!cors) return jsonResponse({ error: "Origin not allowed" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405, cors);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return jsonResponse({ error: "Unauthorized" }, 401, cors);
  }
  const ownerUserId = Deno.env.get("REVENUE_OWNER_USER_ID");
  if (!ownerUserId) return jsonResponse({ error: "Owner access is not configured" }, 503, cors);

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
  if (user.id !== ownerUserId) return jsonResponse({ error: "Forbidden" }, 403, cors);

  const body = await req.json().catch(() => ({}));
  if (body?.checkOnly === true) return jsonResponse({ isOwner: true }, 200, cors);

  const stripeKey = Deno.env.get("STRIPE_TEST_SECRET_KEY");
  if (!stripeKey?.startsWith("sk_test_")) {
    return jsonResponse({ error: "Test-mode Stripe is not configured" }, 503, cors);
  }
  try {
    const stripe = new Stripe(stripeKey, {
      apiVersion: "2023-10-16",
      httpClient: Stripe.createFetchHttpClient(),
    });
    const subscriptions = await listAllPages((startingAfter) =>
      stripe.subscriptions.list({
        status: "all",
        limit: 100,
        expand: ["data.items.data.price", "data.customer"],
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      })
    );
    const oldestVisibleMonth = new Date();
    oldestVisibleMonth.setUTCMonth(oldestVisibleMonth.getUTCMonth() - 12);
    oldestVisibleMonth.setUTCDate(1);
    oldestVisibleMonth.setUTCHours(0, 0, 0, 0);
    const invoices = await listAllPages((startingAfter) =>
      stripe.invoices.list({
        status: "paid",
        limit: 100,
        created: { gte: Math.floor(oldestVisibleMonth.getTime() / 1000) },
        expand: ["data.customer"],
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      })
    );
    const metrics = computeRevenueMetrics({ subscriptions, invoices });
    return jsonResponse({
      connected: true,
      lastRefreshedAt: new Date().toISOString(),
      ...metrics,
    }, 200, cors);
  } catch (error) {
    console.error("Owner revenue query failed");
    return jsonResponse({ error: "Revenue data could not be loaded" }, 502, cors);
  }
});
