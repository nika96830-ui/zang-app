const commonHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

export function corsHeaders(origin: string | null): Record<string, string> | null {
  if (!origin) return {};
  const configuredOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const appBaseUrl = (Deno.env.get("APP_BASE_URL") || "https://seyra-chi.vercel.app");
  if (appBaseUrl) {
    try {
      configuredOrigins.push(new URL(appBaseUrl).origin);
    } catch {
      return null;
    }
  }
  if (!configuredOrigins.includes(origin)) return null;
  return {
    ...commonHeaders,
    "Access-Control-Allow-Origin": origin,
  };
}

export function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export function appBaseUrl(): URL | null {
  const value = (Deno.env.get("APP_BASE_URL") || "https://seyra-chi.vercel.app");
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}
