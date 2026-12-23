import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, toMinor } from '../api.js';
import { PageHead } from '../components.jsx';
import { marketFor } from '../markets.js';
import { useAuth } from '../auth.jsx';

export function PostLoan() {
  const { user, profile, refresh } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ title: '', purpose: '', amount: '', rate: '', term: '12', frequency: 'monthly', minScore: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const market = marketFor(user?.currency);

  if (!profile) {
    return (
      <div className="stack narrow">
        <div className="empty">
          <h3>Set up your credit profile first</h3>
          <p>Lenders need your {market.scoreText}, income and address before they can fund you.</p>
          <Link className="btn primary" to="/profile">Create credit profile</Link>
        </div>
      </div>
    );
  }

  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const loan = await api('POST', '/api/loans', {
        title: f.title, purpose: f.purpose,
        amountRequested: toMinor(f.amount),
        annualRateBps: Math.round(Number(f.rate) * 100),
        termMonths: Number(f.term),
        paymentFrequency: f.frequency,
        minCreditScore: f.minScore ? Number(f.minScore) : null,
      });
      nav(`/loans/${loan.id}`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="stack narrow">
      <PageHead title="Post a loan request" sub="Set the amount and terms you want. You can draw money as it comes in, or wait until the full amount is funded." />
      <form className="form card" onSubmit={submit}>
        {err && <div className="error-box">{err}</div>}
        <div className="field"><label>Title</label><input required value={f.title} onChange={set('title')} placeholder="e.g. Shop expansion" maxLength={80} /></div>
        <div className="field"><label>What is it for?</label><textarea rows={2} value={f.purpose} onChange={set('purpose')} placeholder="A short note lenders will see" /></div>
        <div className="row-3">
          <div className="field"><label>Amount needed ({market.symbol})</label><input type="number" min="0.01" step="0.01" required value={f.amount} onChange={set('amount')} /></div>
          <div className="field"><label>Interest rate (% per year)</label><input type="number" min="0" max="60" step="0.1" required value={f.rate} onChange={set('rate')} /></div>
          <div className="field"><label>Term (months)</label><input type="number" min="1" max="360" required value={f.term} onChange={set('term')} /></div>
        </div>
        <div className="row">
          <div className="field">
            <label>Repayment frequency</label>
            <select value={f.frequency} onChange={set('frequency')}>
              <option value="monthly">Monthly {market.instalment}</option>
              <option value="quarterly">Quarterly {market.instalment}</option>
              <option value="bullet">Bullet — principal + interest at the end</option>
            </select>
          </div>

        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn primary" disabled={busy}>{busy ? 'Posting…' : 'Post request'}</button>
          <button type="button" className="btn ghost" onClick={() => nav(-1)}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
