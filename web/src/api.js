import { marketFor } from './markets.js';

const TOKEN_KEY = 'crebit_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/* Money helpers — the API uses paise or cents; the UI uses rupees or dollars. */
export const toMinor = (major) => Math.round(Number(major) * 100);
/** A formatter for one currency: moneyIn('USD')(1250) is "$12.50". */
export const moneyIn = (currency = 'INR') => {
  const format = new Intl.NumberFormat(marketFor(currency).locale, { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return (minor) => format.format(minor / 100);
};
export const fmtRate = (bps) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}% p.a.`;
export const freqLabel = { monthly: 'Monthly', quarterly: 'Quarterly', bullet: 'Bullet (one payment at end)' };
