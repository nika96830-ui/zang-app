# Stripe for ZANG

The current branch prepares server-side Stripe Checkout in sandbox. The settings UI does not expose a purchase button. Before enabling checkout, complete and test the signed subscription webhook and verify the sandbox account belongs to ZANG.

Configure the existing isolated Supabase test environment with `ZANG_STRIPE_SANDBOX_KEY`, `ZANG_STRIPE_SANDBOX_FREELANCE_PRICE`, and `ZANG_STRIPE_SANDBOX_ORIGIN`. Enter credentials in Supabase Edge Function Secrets. The code accepts only test keys and an exact HTTPS test origin. Set `ZANG_STRIPE_SANDBOX_ENABLED=true` only after the webhook works in that environment.

The server controls the price and return URLs. The webhook must reconcile verified subscription state, handle retries and delayed events, and preserve Lemon Squeezy access and history during the transition. Team remains unavailable until its quota is defined.
