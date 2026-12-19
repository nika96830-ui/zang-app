import { useI18n } from '../i18n/I18nProvider';
import { billingCopy, prices } from '../billing/catalog';

export function BillingCatalog() {
  const { locale } = useI18n();
  const c = billingCopy[locale];
  return (
    <>
      <p style={{ color: 'var(--muted)', marginBottom: 12 }}>{c.vat}</p>
      <div className="landing-prices">
        <div className="price-card"><h3>{c.starter}</h3><p className="price">{c.free}</p></div>
        <div className="price-card featured"><h3>{c.freelance}</h3><p className="price">{prices.freelanceMonthly} € / {c.month}</p><p>{prices.freelanceAnnual} € / {c.year}</p></div>
        <div className="price-card"><h3>{c.team}</h3><p className="price">{prices.teamMonthly} € / {c.month}</p><p>{prices.teamAnnual} € / {c.year}</p></div>
        <div className="price-card"><h3>{c.addon}</h3><p className="price">{prices.addon} €</p><p>{c.once}</p></div>
      </div>
      <p role="status" style={{ color: 'var(--muted)', marginTop: 12 }}>{c.pending}</p>
    </>
  );
}
