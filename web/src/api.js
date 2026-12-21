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

/* Money helpers — API works in paise; UI works in rupees. */
export const rupeesToPaise = (rupees) => Math.round(Number(rupees) * 100);
export const fmtINR = (paise, { decimals = false } = {}) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR',
    minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: 2,
  }).format(paise / 100);
export const fmtRate = (bps) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}% p.a.`;
export const freqLabel = { monthly: 'Monthly', quarterly: 'Quarterly', bullet: 'Bullet (one payment at end)' };
