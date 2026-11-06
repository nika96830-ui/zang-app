import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { lemonConfig, lemonList } from "../_shared/lemon.js";
import { publicRuntimeKey } from "../_shared/lemon-runtime.ts";
import { corsHeaders, jsonResponse } from "../_shared/http.ts";
import { computeRevenueMetrics } from "../_shared/revenue-metrics.js";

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


  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = publicRuntimeKey();
  if (!supabaseUrl || !anonKey) {
    return jsonResponse({ error: "Authentication is not configured" }, 503, cors);
  }
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return jsonResponse({ error: "Unauthorized" }, 401, cors);
  const body = await req.json().catch(() => ({}));
  if (!ownerUserId) return body?.checkOnly === true
    ? jsonResponse({ isOwner: false }, 200, cors)
    : jsonResponse({ error: "Owner access is not configured" }, 503, cors);
  if (user.id !== ownerUserId) return jsonResponse({ error: "Forbidden" }, 403, cors);
  if (body?.checkOnly === true) return jsonResponse({ isOwner: true }, 200, cors);

  let config;
  try { config = lemonConfig((name: string) => Deno.env.get(name)); }
  catch { return jsonResponse({ error: "Lemon Squeezy test payments are not configured" }, 503, cors); }
  try {
    const allSubscriptions = await lemonList(config, `/subscriptions?filter[store_id]=${config.storeId}&filter[variant_id]=${config.variantId}`);
    const subscriptions = allSubscriptions.filter((s: { id: string; attributes: { test_mode: boolean; store_id: number; variant_id: number } }) =>
      s.attributes.test_mode === true && String(s.attributes.store_id) === config.storeId && String(s.attributes.variant_id) === config.variantId);
    const ids = new Set(subscriptions.map((s: { id: string }) => s.id));
    const allInvoices = await lemonList(config, `/subscription-invoices?filter[store_id]=${config.storeId}`);
    const invoices = allInvoices.filter((i: { attributes: { test_mode: boolean; store_id: number; subscription_id: number; currency: string } }) =>
      i.attributes.test_mode === true && String(i.attributes.store_id) === config.storeId && ids.has(String(i.attributes.subscription_id)));
    if (invoices.some((i: { attributes: { currency: string } }) => i.attributes.currency.toLowerCase() !== "azn")) {
      throw new Error("Revenue currency differs from the configured AZN plan");
    }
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
