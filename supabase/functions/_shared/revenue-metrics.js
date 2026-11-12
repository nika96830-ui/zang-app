// Estimates use current monthly pricing; this is not an accounting/payout statement.
export function computeRevenueMetrics({ subscriptions, invoices, currency = 'azn', now = new Date(), monthCount = 12 }) {
  const months = Array.from({ length: monthCount }, (_, i) => {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthCount + 1 + i, 1));
    return { month: start.toISOString().slice(0, 7), start: start.getTime(),
      end: Math.min(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1), now.getTime()),
      mrr: 0, newMrr: 0, churnedMrr: 0, collectedRevenue: 0 };
  });
  const customers = new Map();
  for (const subscription of subscriptions) {
    const a = subscription.attributes;
    const history = invoices.filter((i) => String(i.attributes.subscription_id) === subscription.id)
      .sort((x, y) => Date.parse(y.attributes.created_at) - Date.parse(x.attributes.created_at));
    const last = history.find((i) => ['paid', 'refunded'].includes(i.attributes.status))?.attributes;
    if (!last || last.currency.toLowerCase() !== currency) continue;
    const recurring = Math.max(0, Number(last.subtotal) - Number(last.discount_total || 0)) / 100;
    const customerId = String(a.customer_id);
    const customer = customers.get(customerId) || { name: a.user_name || a.user_email || 'Customer',
      email: a.user_email || '', recurringRevenue: 0, totalRevenue: 0 };
    const start = Date.parse(a.created_at);
    const end = a.ends_at ? Date.parse(a.ends_at) : Infinity;
    for (const month of months) {
      if (start >= month.start && start < month.end) month.newMrr += recurring;
      if (end >= month.start && end < month.end) month.churnedMrr += recurring;
      if (start < month.end && end >= month.end && !['unpaid', 'expired', 'paused', 'past_due'].includes(a.status)) month.mrr += recurring;
    }
    if (['active', 'cancelled'].includes(a.status) && end > now.getTime()) customer.recurringRevenue += recurring;
    customers.set(customerId, customer);
  }
  for (const invoice of invoices) {
    const a = invoice.attributes;
    if (!['paid', 'refunded'].includes(a.status) || a.currency.toLowerCase() !== currency) continue;
    const month = months.find((m) => Date.parse(a.created_at) >= m.start && Date.parse(a.created_at) < m.end);
    if (!month) continue;
    const net = Math.max(0, Number(a.total) - Number(a.refunded_amount || 0)) / 100;
    month.collectedRevenue += net;
    const customer = customers.get(String(a.customer_id));
    if (customer) customer.totalRevenue += net;
  }
  const money = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
  return { currency, monthlyMetrics: months.map(({ start: _start, end: _end, ...m }) => ({
    ...m, mrr: money(m.mrr), newMrr: money(m.newMrr), churnedMrr: money(m.churnedMrr), collectedRevenue: money(m.collectedRevenue),
  })), topCustomers: [...customers.values()].map((c) => ({ ...c,
    recurringRevenue: money(c.recurringRevenue), totalRevenue: money(c.totalRevenue) }))
    .sort((a, b) => b.recurringRevenue - a.recurringRevenue || b.totalRevenue - a.totalRevenue).slice(0, 10),
  methodologyNote: 'Lemon Squeezy: estimated historical monthly revenue uses current invoice pricing. Collected totals include tax, subtract recorded refunds in the original invoice month, and exclude provider fees. This is not a payout statement.',
  };
}
