import { useState } from 'react';
import { pricingForLocale } from '../lib/pricing';
import { supabase } from '../lib/supabase';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider';

const labels = {
  ru: {month:'Ежемесячно',year:'Ежегодно',extra:'+5 часов',buy:'Купить',notice:'Предпросмотр тарифов. Оплата отключена. Подписка и баланс не изменились.'},
  az: {month:'Aylıq',year:'İllik',extra:'+5 saat',buy:'Al',notice:'Tariflərə ön baxış. Ödəniş bağlıdır. Abunə və balans dəyişməyib.'},
  tr: {month:'Aylık',year:'Yıllık',extra:'+5 saat',buy:'Satın al',notice:'Tarife önizlemesi. Ödeme kapalı. Abonelik ve bakiye değişmedi.'},
  en: {month:'Monthly',year:'Yearly',extra:'+5 hours',buy:'Buy',notice:'Plan preview. Payments are disabled. Your subscription and balance are unchanged.'},
  de: {month:'Monatlich',year:'Jährlich',extra:'+5 Stunden',buy:'Kaufen',notice:'Tarifvorschau. Zahlungen sind deaktiviert. Abo und Guthaben bleiben unverändert.'}
};
const teamSeats = {
  az: '5 nəfərədək',
  en: 'Up to 5 people',
  tr: '5 kişiye kadar',
  ru: 'До 5 человек',
  de: 'Bis zu 5 Personen',
};

const status = {
  az: ['Test ödənişi', 'Ödəniş sınağı açılmadı. Yenidən cəhd edin.', 'Sınaq rejimi. Pul tutulmur.'],
  en: ['Test checkout', 'Could not open test checkout. Try again.', 'Preview mode. No money is charged.'],
  tr: ['Test ödemesi', 'Test ödeme sayfası açılamadı. Yeniden deneyin.', 'Deneme modu. Ücret alınmaz.'],
  ru: ['Тестовая оплата', 'Не удалось открыть тестовую оплату. Попробуйте ещё раз.', 'Тестовый режим. Списаний нет.'],
  de: ['Testzahlung', 'Die Testzahlung konnte nicht geöffnet werden. Erneut versuchen.', 'Vorschaumodus. Es wird kein Geld abgebucht.'],
};

export function BillingPage() {
  const { locale, t } = useI18n();
  const c = labels[locale];
  const prices = pricingForLocale(locale);
  const teamTitle = t.settings.planTeam + ' · ' + teamSeats[locale];
  type Plan = [offerId: string, title: string, price: string, period?: string];
  const plans: Plan[] = [
    ['starter', 'Starter', prices.starter],
    ['zang-freelance-monthly', t.settings.planFreelance, prices.freelanceMonthly, c.month],
  ];
  plans.push(['zang-team-monthly', teamTitle, prices.teamMonthly, c.month]);
  if (prices.teamAnnual) {
    plans.push(['zang-team-annual', teamTitle, prices.teamAnnual, c.year]);
  }
  plans.push(['zang-addon-5h', c.extra, prices.topup]);
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const canPreview = /^https:\/\/ipozahulbphrgvzoikss\.supabase\.co\/?$/.test(import.meta.env.VITE_SUPABASE_URL ?? '');
  const currentOffer = canPreview ? plans.find(([id]) => id !== 'starter' && id === query.get('previewOffer')) : null;
  const [testLabel, errorLabel, previewLabel] = status[locale];
  async function openCheckout(offerId: string) {
    setFailed(false);
    setPending(true);
    const expected = '/billing/return?' + new URLSearchParams({ previewOffer: offerId });
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout', { body: { offerId } });
      if (error || data?.mode !== 'preview' || data.checkoutUrl !== expected) throw new Error('checkout unavailable');
      navigate(expected);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return <div style={{maxWidth:640,margin:'0 auto',padding:'20px 16px 100px'}}>
    <Link to="/settings">← {t.settings.title}</Link>
    <h1 className="page-title">{t.settings.plan}</h1>
    <p style={{marginBlock:16}}>{c.notice}</p>
    {failed && <p role="alert">{errorLabel}</p>}
    {currentOffer ? <section className="meeting-card">
      <h2>{testLabel}</h2><p>{previewLabel}</p><p>{currentOffer[1]}</p><p>{currentOffer[2]}</p>{currentOffer[3] && <p>{currentOffer[3]}</p>}
      <Link to="/billing">← {t.settings.plan}</Link>
    </section> : plans.map(([id,title,price,period])=><section className="meeting-card" key={id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',marginBottom:12}}>
      <div><strong>{title}</strong><div>{price}</div>{period && <small>{period}</small>}</div>
      {id!=='starter' && <button className="btn btn-secondary" disabled={!canPreview || pending} onClick={() => void openCheckout(id)}>{canPreview ? testLabel : c.buy}</button>}
    </section>)}
  </div>;
}
