import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { BillingCatalog } from '../components/BillingCatalog';
import { billingCopy } from '../billing/catalog';

export function BillingPage({ returning = false }: { returning?: boolean }) {
  const { locale } = useI18n();
  const c = billingCopy[locale];
  return (
    <div className="legal-page">
      <Link to="/" className="legal-back">← {c.home}</Link>
      <LanguageSwitcher />
      <h1>{returning ? c.returnTitle : c.title}</h1>
      {returning ? <p role="status">{c.returnText}</p> : <BillingCatalog />}
      <p><a href="mailto:zang.support@phoyenix.com">{c.support}</a></p>
      <nav className="legal-links">
        <Link to="/terms">{c.terms}</Link> · <Link to="/privacy">{c.privacy}</Link> · <Link to="/refund">{c.refund}</Link>
      </nav>
    </div>
  );
}
