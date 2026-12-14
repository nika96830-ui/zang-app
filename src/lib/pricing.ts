import type { Locale } from '../i18n/types';

const amountsAzn = {
  starter: 0,
  freelanceMonthly: 19,
  teamMonthly: 59,
  teamAnnual: 320,
  topup: 9,
};

// Fixed reference rates from the Central Bank of Azerbaijan, 2026-12-14.
// Each quote is in ten-thousandths of an AZN for the given number of foreign units.
const rates = {
  az: { region: 'az-AZ', currency: 'AZN', units: 1, quote: 10_000 },
  ru: { region: 'ru-RU', currency: 'RUB', units: 100, quote: 20_539 },
  tr: { region: 'tr-TR', currency: 'TRY', units: 1, quote: 332 },
  de: { region: 'de-DE', currency: 'EUR', units: 1, quote: 18_335 },
  en: { region: 'en-US', currency: 'USD', units: 1, quote: 17_000 },
};

export function pricingForLocale(locale: Locale) {
  const { region, currency, units, quote } = rates[locale];
  const formatter = new Intl.NumberFormat(region, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  const formatPrice = (azn: number) => {
    const minorUnits = Math.round(azn * units * 1_000_000 / quote);
    const amount = minorUnits / 100;
    if (currency === 'TRY') {
      const number = formatter.formatToParts(amount)
        .filter(part => part.type !== 'currency')
        .map(part => part.value)
        .join('')
        .trim();
      return number + ' TL';
    }
    return formatter.format(amount);
  };
  return {
    starter: formatPrice(amountsAzn.starter),
    freelanceMonthly: formatPrice(amountsAzn.freelanceMonthly),
    teamMonthly: formatPrice(amountsAzn.teamMonthly),
    teamAnnual: formatPrice(amountsAzn.teamAnnual),
    topup: formatPrice(amountsAzn.topup),
  };
}
