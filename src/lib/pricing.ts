import type { Locale } from '../i18n/types';

const AZERBAIJAN = {
  starter: '0 ₼',
  freelanceMonthly: '19 ₼',
  teamMonthly: '59 ₼',
  topup: '9 ₼',
};

const GERMANY = {
  starter: '0 €',
  freelanceMonthly: '10 €',
  freelanceAnnual: '95 €',
  teamMonthly: '32 €',
  teamAnnual: '320 €',
  topup: '5 €',
};

export function pricingForLocale(locale: Locale) {
  return locale === 'de'
    ? GERMANY
    : { ...AZERBAIJAN, freelanceAnnual: undefined, teamAnnual: undefined };
}
