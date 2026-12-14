// Shared CORS allow-list for ZANG Supabase Edge Functions.
// Keep every browser-facing function (process-meeting, export-tasks, create-checkout, ...)
// on this single list so a stale hardcoded domain in one function can't silently diverge
// from the others. The billing webhook is server-to-server.
//
// `ALLOWED_ORIGIN` (Supabase secret) always takes priority when it is set, so an operator
// can override or narrow the list per-environment without a code change.

export const PRODUCTION_ORIGIN = 'https://zang.phoyenix.com';

// Known browser origins ZANG is actually served from today. Add a new one here (not as a
// one-off hardcode inside a single function) when the project adds another real domain.
export const KNOWN_ORIGINS = [PRODUCTION_ORIGIN, 'https://www.zang.phoyenix.com'];

function configuredOrigin(): string | undefined {
  const configured = Deno.env.get('ALLOWED_ORIGIN');
  if (!configured) return undefined;
  try {
    return new URL(configured).origin;
  } catch {
    // A malformed secret should not take the allow-list down; fall back to the known list.
    return undefined;
  }
}

// The origin value to echo back: the caller's own Origin when it is allowed, otherwise the
// configured/default origin. Never a wildcard, so a browser never treats a response to an
// untrusted site as CORS-enabled.
export function resolveOrigin(requestOrigin: string | null): string {
  const configured = configuredOrigin();
  const preview = /^https:\/\/ipozahulbphrgvzoikss\.supabase\.co\/?$/.test(Deno.env.get("SUPABASE_URL") ?? "")
    ? ["https://zang-git-iphone-qa-zangui.vercel.app"]
    : [];
  const allowList = [...(configured ? [configured] : []), ...KNOWN_ORIGINS, ...preview];
  if (requestOrigin && allowList.includes(requestOrigin)) return requestOrigin;
  return configured ?? PRODUCTION_ORIGIN;
}

// Requests without an Origin are handled by the endpoint's own authentication.
export function isRejectedOrigin(requestOrigin: string | null): boolean {
  return requestOrigin !== null && resolveOrigin(requestOrigin) !== requestOrigin;
}

export function corsHeaders(requestOrigin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveOrigin(requestOrigin),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}
