// The two places Crebit operates. Amounts are always integer minor units (paise or cents).
export const MARKETS = {
  IN: { country: 'IN', name: 'India', currency: 'INR', locale: 'en-IN', maxScore: 900 },
  US: { country: 'US', name: 'United States', currency: 'USD', locale: 'en-US', maxScore: 850 },
};
export const marketOf = (country) => MARKETS[country];
export const isCurrency = (c) => Object.values(MARKETS).some((m) => m.currency === c);

export function formatMoney(minor, currency) {
  const { locale } = Object.values(MARKETS).find((m) => m.currency === currency);
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(minor / 100);
}
