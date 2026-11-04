import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, RefreshCw, ShieldCheck } from "lucide-react";
import { useI18n } from "../i18n/I18nProvider";
import {
  BillingRequestError,
  loadOwnerRevenue,
  type OwnerRevenue,
} from "../services/billing";
import { formatRevenue, MrrTrendChart, RevenueMovementChart } from "../components/RevenueCharts";

export function OwnerRevenuePage() {
  const { t } = useI18n();
  const [data, setData] = useState<OwnerRevenue | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"denied" | "notConfigured" | "load" | null>(null);

  const refresh = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setData(await loadOwnerRevenue());
    } catch (requestError) {
      setData(null);
      if (requestError instanceof BillingRequestError && requestError.status === 403) {
        setError("denied");
      } else if (requestError instanceof BillingRequestError && requestError.status === 503) {
        setError("notConfigured");
      } else {
        setError("load");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const latest = data?.monthlyMetrics.at(-1);
  const collectedTotal = useMemo(
    () => data?.monthlyMetrics.reduce((sum, month) => sum + month.collectedRevenue, 0) ?? 0,
    [data],
  );

  return (
    <div className="owner-revenue-page">
      <header className="page-header revenue-page-header">
        <Link className="revenue-back-link" to="/settings">
          <ArrowLeft size={16} /> {t.revenue.backToSettings}
        </Link>
        <div className="revenue-title-row">
          <div>
            <p className="revenue-owner-label"><ShieldCheck size={14} /> Owner-only</p>
            <h1 className="page-title">{t.revenue.title}</h1>
            <p className="revenue-subtitle">{t.revenue.subtitle}</p>
          </div>
          <button className="btn btn-secondary revenue-refresh" onClick={() => void refresh(true)} disabled={loading || refreshing}>
            <RefreshCw size={16} className={refreshing ? "spin-icon" : ""} />
            {refreshing ? t.revenue.refreshing : t.revenue.refresh}
          </button>
        </div>
      </header>

      {loading && <div className="meeting-card revenue-message">{t.loading}</div>}
      {error && (
        <div className="meeting-card revenue-message" role="alert">
          {error === "denied" ? t.revenue.accessDenied : error === "notConfigured" ? t.revenue.notConfigured : t.revenue.loadError}
        </div>
      )}

      {data && (
        <>
          <section className="revenue-metrics-grid" aria-label={t.revenue.title}>
            <MetricCard label={t.revenue.currentMrr} value={formatRevenue(latest?.mrr ?? 0, data.currency)} />
            <MetricCard label={t.revenue.newMrr} value={formatRevenue(latest?.newMrr ?? 0, data.currency)} accent="new" />
            <MetricCard label={t.revenue.churnedMrr} value={formatRevenue(latest?.churnedMrr ?? 0, data.currency)} accent="churn" />
            <MetricCard label={t.revenue.collectedRevenue} value={formatRevenue(collectedTotal, data.currency)} />
          </section>

          <section className="meeting-card revenue-section">
            <div className="revenue-section-heading">
              <h2>{t.revenue.mrrTrend}</h2>
              <span>{data.currency.toUpperCase()}</span>
            </div>
            {data.monthlyMetrics.length ? (
              <MrrTrendChart data={data.monthlyMetrics} currency={data.currency} />
            ) : <p className="revenue-empty">{t.revenue.empty}</p>}
          </section>

          <section className="meeting-card revenue-section">
            <div className="revenue-section-heading">
              <h2>{t.revenue.movement}</h2>
              <div className="revenue-legend">
                <span><i className="legend-new" /> {t.revenue.newMrr}</span>
                <span><i className="legend-churn" /> {t.revenue.churnedMrr}</span>
              </div>
            </div>
            <RevenueMovementChart data={data.monthlyMetrics} />
          </section>

          <section className="meeting-card revenue-section">
            <div className="revenue-section-heading">
              <h2>{t.revenue.topCustomers}</h2>
              <span>{data.topCustomers.length}</span>
            </div>
            {data.topCustomers.length ? (
              <div className="revenue-table-scroll">
                <table className="revenue-table">
                  <thead>
                    <tr>
                      <th>{t.revenue.customer}</th>
                      <th>{t.revenue.recurringRevenue}</th>
                      <th>{t.revenue.totalRevenue}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topCustomers.map((customer) => (
                      <tr key={`${customer.email}:${customer.name}`}>
                        <td>
                          <strong>{customer.name}</strong>
                          {customer.email && <small>{customer.email}</small>}
                        </td>
                        <td>{formatRevenue(customer.recurringRevenue, data.currency)}</td>
                        <td>{formatRevenue(customer.totalRevenue, data.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="revenue-empty">{t.revenue.noCustomerData}</p>}
          </section>
          <p className="revenue-methodology">{data.methodologyNote || t.revenue.methodology}</p>
          <p className="revenue-last-updated">{t.revenue.lastUpdated}: {new Date(data.lastRefreshedAt).toLocaleString()}</p>
        </>
      )}
    </div>
  );
}

function MetricCard({ label, value, accent }: { label: string; value: string; accent?: "new" | "churn" }) {
  return (
    <div className={`meeting-card revenue-metric-card ${accent ? `revenue-${accent}` : ""}`}>
      <p>{label}</p>
      <strong>{value}</strong>
    </div>
  );
}
