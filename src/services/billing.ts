import { supabase } from "../lib/supabase";

export type BillingPlan = "freelance";

export interface MonthlyRevenueMetric {
  month: string;
  mrr: number;
  newMrr: number;
  churnedMrr: number;
  collectedRevenue: number;
}

export interface TopRevenueCustomer {
  name: string;
  email: string;
  recurringRevenue: number;
  totalRevenue: number;
}

export interface OwnerRevenue {
  connected: boolean;
  currency: string;
  lastRefreshedAt: string;
  monthlyMetrics: MonthlyRevenueMetric[];
  topCustomers: TopRevenueCustomer[];
  methodologyNote: string;
}

export class BillingRequestError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = "BillingRequestError";
  }
}

function getStatus(error: unknown): number | undefined {
  const context = (error as { context?: { status?: number } } | null)?.context;
  return context?.status;
}

export async function startCheckout(plan: BillingPlan, quantity = 1): Promise<string> {
  const { data, error } = await supabase.functions.invoke("create-checkout", {
    body: { plan, quantity },
  });
  if (error) throw new BillingRequestError(error.message, getStatus(error));
  if (!data?.url || typeof data.url !== "string") {
    throw new BillingRequestError("Checkout URL was not returned");
  }
  return data.url;
}

export async function checkRevenueOwner(): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke("owner-revenue", {
    body: { checkOnly: true },
  });
  return !error && data?.isOwner === true;
}

export async function loadOwnerRevenue(): Promise<OwnerRevenue> {
  const { data, error } = await supabase.functions.invoke("owner-revenue", {
    body: {},
  });
  if (error) throw new BillingRequestError(error.message, getStatus(error));
  if (!data || !Array.isArray(data.monthlyMetrics) || !Array.isArray(data.topCustomers)) {
    throw new BillingRequestError("Revenue response is incomplete");
  }
  return data as OwnerRevenue;
}

export async function openCustomerPortal(): Promise<string> {
  const { data, error } = await supabase.functions.invoke("customer-portal", { body: {} });
  if (error || typeof data?.url !== "string") throw new BillingRequestError("Subscription management is unavailable");
  return data.url;
}
