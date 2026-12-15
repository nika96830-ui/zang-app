// Provider-neutral helpers. Provider-specific parsing and the exact signature scheme
// must be filled in after the payment provider's documentation is confirmed.
import { TIME_TOPUP_SECONDS } from './usage-quota.js';

const PLANS = ['free', 'freelance', 'team'];
const STATUSES = ['active', 'trialing', 'past_due', 'canceled', 'expired'];

export function normalizeSubscriptionEvent(input) {
  const e = input ?? {};
  const bad = (reason) => { throw new Error('INVALID_SUBSCRIPTION_EVENT: ' + reason); };
  if (typeof e.provider !== 'string' || !e.provider) bad('provider');
  if (typeof e.eventId !== 'string' || !e.eventId) bad('eventId');
  if (typeof e.eventType !== 'string' || !e.eventType) bad('eventType');
  if (typeof e.userId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(e.userId)) bad('userId');
  if (!PLANS.includes(e.plan)) bad('plan');
  if (!STATUSES.includes(e.status)) bad('status');
  const start = e.periodStart ? new Date(e.periodStart) : null;
  const end = e.periodEnd ? new Date(e.periodEnd) : null;
  if ((start && Number.isNaN(start.getTime())) || (end && Number.isNaN(end.getTime()))) bad('period');
  if (e.plan !== 'free' && (e.status === 'active' || e.status === 'trialing') && (!start || !end || end <= start)) bad('period required for paid active plan');
  return {
    p_provider: e.provider, p_event_id: e.eventId, p_event_type: e.eventType, p_user_id: e.userId,
    p_plan: e.plan, p_status: e.status,
    p_period_start: start ? start.toISOString() : null, p_period_end: end ? end.toISOString() : null,
    p_cancel_at_period_end: e.cancelAtPeriodEnd === true,
  };
}

// A confirmed "+5 hours" time top-up purchase (docs/BILLING.md: 18,000 seconds for 9 AZN,
// without buying a new plan). Only this one package is approved today, so secondsToAdd must
// match TIME_TOPUP_SECONDS exactly — this intentionally fails closed rather than guessing at a
// per-amount price for a package GERCON has not been confirmed to offer. Extend the allowed set
// here (not by loosening this check ad hoc) once a second package is approved.
export function normalizeTopupEvent(input) {
  const e = input ?? {};
  const bad = (reason) => { throw new Error('INVALID_TOPUP_EVENT: ' + reason); };
  if (typeof e.provider !== 'string' || !e.provider) bad('provider');
  if (typeof e.eventId !== 'string' || !e.eventId) bad('eventId');
  if (typeof e.userId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(e.userId)) bad('userId');
  if (e.secondsToAdd !== TIME_TOPUP_SECONDS) bad('secondsToAdd');
  return { p_provider: e.provider, p_event_id: e.eventId, p_user_id: e.userId, p_seconds: e.secondsToAdd };
}

// Generic HMAC-SHA256 check with constant-time comparison. Confirm the provider's real scheme
// (algorithm, header name, encoding, signed payload) before use.
export async function verifyHmacSha256Hex(secret, rawBody, signatureHex) {
  if (!secret || typeof signatureHex !== 'string' || !/^[0-9a-f]+$/i.test(signatureHex)) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(rawBody)));
  const expected = Array.from(mac, b => b.toString(16).padStart(2, '0')).join('');
  const given = signatureHex.toLowerCase();
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
