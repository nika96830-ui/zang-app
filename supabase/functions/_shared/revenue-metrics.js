const trackedCurrency = "azn";

function recurringAmount(subscription) {
  let total = 0;
  for (const item of subscription.items?.data ?? []) {
    const price = item.price;
    if (!price || typeof price === "string" || price.currency !== trackedCurrency) continue;
    const amount = Number(price.unit_amount_decimal ?? price.unit_amount ?? 0);
    const interval = price.recurring?.interval;
    const intervalCount = Math.max(1, Number(price.recurring?.interval_count ?? 1));
    let monthlyAmount = 0;
    if (interval === "month") monthlyAmount = amount / intervalCount;
    else if (interval === "year") monthlyAmount = amount / (12 * intervalCount);
    else if (interval === "week") monthlyAmount = amount * 52 / (12 * intervalCount);
    else if (interval === "day") monthlyAmount = amount * 365 / (12 * intervalCount);
    total += monthlyAmount * Math.max(1, Number(item.quantity ?? 1));
  }
  return total / 100;
}

function customerInfo(customer) {
  if (!customer || typeof customer === "string") return {};
  return {
    name: customer.name || "",
    email: customer.email || "",
  };
}

function subscriptionEndMs(subscription) {
  if (subscription.ended_at) return subscription.ended_at * 1000;
  if (subscription.cancel_at_period_end && subscription.current_period_end) {
    return subscription.current_period_end * 1000;
  }
  if (subscription.status === "canceled" && subscription.canceled_at) {
    return subscription.canceled_at * 1000;
  }
  return null;
}

export function computeRevenueMetrics({ subscriptions, invoices, now = new Date(), monthCount = 12 }) {
  const endOfCurrentMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const months = [];
  for (let offset = monthCount - 1; offset >= 0; offset -= 1) {
    const date = new Date(endOfCurrentMonth);
    date.setUTCMonth(date.getUTCMonth() - (offset + 1));
    months.push({
      key: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
      start: Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1),
      nextStart: Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1),
      mrr: 0,
      newMrr: 0,
      churnedMrr: 0,
      collectedRevenue: 0,
    });
  }

  const currentMrrByCustomer = new Map();
  const currentCustomerInfo = new Map();
  const totalRevenueByCustomer = new Map();
  const invoiceCustomerInfo = new Map();

  for (const subscription of subscriptions ?? []) {
    const amount = recurringAmount(subscription);
    if (!amount) continue;
    const customerId = typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer?.id;
    if (!customerId) continue;
    currentCustomerInfo.set(customerId, {
      ...(currentCustomerInfo.get(customerId) ?? {}),
      ...customerInfo(subscription.customer),
    });

    const statusIsReportable = ["active", "trialing", "past_due", "unpaid", "canceled"].includes(subscription.status);
    if (!statusIsReportable) continue;
    const startMs = Number(subscription.created ?? 0) * 1000;
    const endMs = subscriptionEndMs(subscription);
    const createdMonth = months.find((month) => startMs >= month.start && startMs < month.nextStart);
    const endedMonth = endMs === null
      ? undefined
      : months.find((month) => endMs >= month.start && endMs < month.nextStart);
    if (createdMonth) createdMonth.newMrr += amount;
    if (endedMonth && subscription.status === "canceled") endedMonth.churnedMrr += amount;

    for (const month of months) {
      const beganByMonthEnd = startMs < month.nextStart;
      const stillActiveAtMonthEnd = endMs === null || endMs >= month.nextStart;
      if (beganByMonthEnd && stillActiveAtMonthEnd) month.mrr += amount;
    }

    if (
      ["active", "trialing"].includes(subscription.status) &&
      (endMs === null || endMs > now.getTime())
    ) {
      currentMrrByCustomer.set(customerId, (currentMrrByCustomer.get(customerId) ?? 0) + amount);
    }
  }

  for (const invoice of invoices ?? []) {
    if (invoice.status !== "paid" || invoice.currency !== trackedCurrency) continue;
    const customerId = typeof invoice.customer === "string"
      ? invoice.customer
      : invoice.customer?.id;
    if (!customerId) continue;
    const paidAt = Number(invoice.status_transitions?.paid_at ?? invoice.created ?? 0) * 1000;
    const month = months.find((item) => paidAt >= item.start && paidAt < item.nextStart);
    if (!month) continue;
    const paid = Number(invoice.amount_paid ?? 0) / 100;
    month.collectedRevenue += paid;
    totalRevenueByCustomer.set(customerId, (totalRevenueByCustomer.get(customerId) ?? 0) + paid);
    invoiceCustomerInfo.set(customerId, {
      ...(invoiceCustomerInfo.get(customerId) ?? {}),
      ...customerInfo(invoice.customer),
    });
  }

  const customerIds = new Set([
    ...currentMrrByCustomer.keys(),
    ...totalRevenueByCustomer.keys(),
  ]);
  const topCustomers = [...customerIds]
    .map((id) => {
      const details = {
        ...(invoiceCustomerInfo.get(id) ?? {}),
        ...(currentCustomerInfo.get(id) ?? {}),
      };
      return {
        name: details.name || details.email || "Stripe customer",
        email: details.email || "",
        recurringRevenue: currentMrrByCustomer.get(id) ?? 0,
        totalRevenue: totalRevenueByCustomer.get(id) ?? 0,
      };
    })
    .sort((a, b) => b.recurringRevenue - a.recurringRevenue || b.totalRevenue - a.totalRevenue)
    .slice(0, 10);

  return {
    currency: trackedCurrency,
    monthlyMetrics: months.map(({ key, mrr, newMrr, churnedMrr, collectedRevenue }) => ({
      month: key,
      mrr: roundMoney(mrr),
      newMrr: roundMoney(newMrr),
      churnedMrr: roundMoney(churnedMrr),
      collectedRevenue: roundMoney(collectedRevenue),
    })),
    topCustomers,
    methodologyNote: "Historical MRR uses each subscription’s current recurring price; past price changes are not available from current subscription records.",
  };
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
