import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, moneyIn, toMinor } from '../api.js';
import { useAuth } from '../auth.jsx';
import { marketFor } from '../markets.js';
import { PageHead } from '../components.jsx';
import { schedule } from '../returns.js';

const EACH = { monthly: 'a month', quarterly: 'a quarter', bullet: 'at the end' };

export function Borrow() {
  const { user, profile } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ amount: '', title: '', rate: '12', frequency: 'monthly', term: '12', purpose: '' });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const market = marketFor(user.currency), money = moneyIn(user.currency);
  if (!profile) return <div className="narrow"><PageHead title="First, tell lenders about you" sub={`They see your ${market.scoreText}, income and city before they lend.`} /><Link className="btn" to="/profile">Set up your credit profile</Link></div>;

  const amount = toMinor(f.amount), bps = Math.round(Number(f.rate) * 100), term = Number(f.term);
  const ready = Number.isSafeInteger(amount) && amount > 0 && f.rate !== '' && bps >= 0 && bps <= 6000 && Number.isInteger(term) && term >= 1 && term <= 360;
  const rows = ready ? schedule(amount, { annual_rate_bps: bps, term_months: term, payment_frequency: f.frequency }) : [];
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const loan = await api('POST', '/api/loans', { title: f.title, purpose: f.purpose, amountRequested: amount, annualRateBps: bps, termMonths: term, paymentFrequency: f.frequency, minCreditScore: null }); nav(`/loans/${loan.id}`); }
    catch (e) { setErr(e.message); setBusy(false); }
  }
  return (
    <form className="borrow narrow" onSubmit={submit}>
      <PageHead back="/market" backLabel="Market" title="Say what you need" sub="You set the terms. Lenders decide whether to join in." />
      <p className="ask">
        I need {market.symbol}<input aria-label="Amount" className="mid" type="number" min="0.01" step="0.01" required placeholder="amount" value={f.amount} onChange={set('amount')} /> for <input aria-label="What it's for" className="long" required maxLength={80} placeholder="a shop extension" value={f.title} onChange={set('title')} />.
        I'll pay <input aria-label="Interest, percent a year" className="tiny" type="number" min="0" max="60" step="0.01" required value={f.rate} onChange={set('rate')} />% a year and repay <select aria-label="How you repay" value={f.frequency} onChange={set('frequency')}><option value="monthly">monthly</option><option value="quarterly">quarterly</option><option value="bullet">all at once</option></select> over <input aria-label="Months" className="tiny" type="number" min="1" max="360" required value={f.term} onChange={set('term')} /> months.
      </p>
      <div className="outcome" aria-live="polite">{rows.length ? <><b>{money(rows[0].amount)} {EACH[f.frequency]}</b><span>{money(rows.reduce((s, r) => s + r.amount, 0))} in all, including interest. This demo collects only the amount borrowed for now.</span></> : <span>Fill in the amount to see what you'd repay.</span>}</div>
      <div className="field"><label htmlFor="purpose">Anything lenders should know? (optional)</label><textarea id="purpose" rows={3} value={f.purpose} onChange={set('purpose')} /></div>
      {err && <p className="error-box" role="alert">{err}</p>}
      <button className="btn wide" disabled={busy}>{busy ? 'Asking…' : 'Ask lenders'}</button>
    </form>
  );
}
