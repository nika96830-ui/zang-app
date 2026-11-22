// PayPro Global IPN adapter.
// Signature per PayPro Global docs:
// SHA256(ORDER_ID + ORDER_STATUS + ORDER_TOTAL_AMOUNT + CUSTOMER_EMAIL
// + VALIDATION_KEY + TEST_MODE + IPN_TYPE_NAME).

export async function verifyPayProSignature(fields, validationKey) {
  const required = ['ORDER_ID', 'ORDER_STATUS', 'ORDER_TOTAL_AMOUNT', 'CUSTOMER_EMAIL', 'TEST_MODE', 'IPN_TYPE_NAME', 'SIGNATURE'];
  if (!validationKey || required.some((key) => typeof fields[key] !== 'string' || !fields[key])) return false;
  const payload = fields.ORDER_ID + fields.ORDER_STATUS + fields.ORDER_TOTAL_AMOUNT +
    fields.CUSTOMER_EMAIL + validationKey + fields.TEST_MODE + fields.IPN_TYPE_NAME;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const expected = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  const actual = fields.SIGNATURE.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(actual) || actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  return diff === 0;
}

function parseCustomFields(raw) {
  if (!raw) return {};
  const result = {};
  for (const part of raw.split(',')) {
    const i = part.indexOf('=');
    if (i > 0) result[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return result;
}

export function parsePayProIpn(fields, products = {}) {
  const productId = String(fields.PRODUCT_ID ?? '');
  const plan = productId && productId === String(products.freelance ?? '') ? 'freelance'
    : productId && productId === String(products.team ?? '') ? 'team' : null;
  const custom = parseCustomFields(fields.ORDER_CUSTOM_FIELDS);
  const userId = fields.USER_ID ?? custom['x-user-id'] ?? custom['x-supabase-user-id'];
  const eventId = fields.ORDER_ID && fields.IPN_TYPE_ID ? `ppg:${fields.ORDER_ID}:${fields.IPN_TYPE_ID}` : '';
  const type = String(fields.IPN_TYPE_NAME ?? '');
  const statuses = {
    OrderCharged: 'active', SubscriptionChargeSucceed: 'active', SubscriptionRenewed: 'active',
    SubscriptionSuspended: 'past_due', SubscriptionChargeFailed: 'past_due',
    SubscriptionTerminated: 'canceled', SubscriptionFinished: 'expired',
    OrderRefunded: 'canceled', OrderChargedBack: 'canceled',
  };
  const status = statuses[type];
  if (!plan || !userId || !eventId || !status) throw new Error('UNMAPPED_PAYPRO_EVENT');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error('INVALID_USER_ID');
  }
  const nextCharge = fields.SUBSCRIPTION_NEXT_CHARGE_DATE ? new Date(fields.SUBSCRIPTION_NEXT_CHARGE_DATE) : null;
  const periodEnd = nextCharge && !Number.isNaN(nextCharge.getTime()) ? nextCharge : null;
  const periodStart = new Date();
  if (status === 'active' && (!periodEnd || periodEnd <= periodStart)) throw new Error('MISSING_SUBSCRIPTION_PERIOD');
  return {
    p_provider: 'paypro_global', p_event_id: eventId, p_event_type: type, p_user_id: userId,
    p_plan: plan, p_status: status,
    p_period_start: status === 'active' ? periodStart.toISOString() : null,
    p_period_end: status === 'active' ? periodEnd.toISOString() : null,
    p_cancel_at_period_end: false,
  };
}
