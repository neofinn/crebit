import { marketFor } from './markets.js';

const TOKEN_KEY = 'crebit_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

async function http(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

let transport = http;
/** The standalone demo replaces the server with an in-page one. */
export const setTransport = (send) => { transport = send; };
export const api = (method, url, body) => transport(method, url, body);

/* Money helpers — the API uses paise or cents; the UI uses rupees or dollars. */
export const toMinor = (major) => Math.round(Number(major) * 100);
/** A formatter for one currency: moneyIn('USD')(1250) is "$12.50". */
export const moneyIn = (currency = 'INR') => {
  const format = (digits) => new Intl.NumberFormat(marketFor(currency).locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
  const whole = format(0), exact = format(2);
  return (minor) => (minor % 100 === 0 ? whole : exact).format(minor / 100);
};
/** Always two decimals, split so the UI can dim them: { whole: '₹3,991', fraction: '.32' }. */
export const moneyParts = (currency = 'INR', minor) => {
  const parts = new Intl.NumberFormat(marketFor(currency).locale, { style: 'currency', currency }).formatToParts(minor / 100);
  const isFraction = (p) => p.type === 'decimal' || p.type === 'fraction';
  const join = (list) => list.map((p) => p.value).join('');
  return { whole: join(parts.filter((p) => !isFraction(p))), fraction: join(parts.filter(isFraction)) };
};
export const loanRef = (id) => `LN-${String(id).padStart(4, '0')}`;
export const fmtRate = (bps) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}% p.a.`;
export const freqLabel = { monthly: 'Monthly', quarterly: 'Quarterly', bullet: 'One payment' };
