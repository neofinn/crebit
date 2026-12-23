import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { moneyIn, toMinor, freqLabel } from '../api.js';
import { useAuth } from '../auth.jsx';
import { marketFor } from '../markets.js';
import { Amount, PageHead } from '../components.jsx';
import { Icon } from '../icons.jsx';
import { estimateRepayment } from '../returns.js';
import { WalletTools } from '../WalletTools.jsx';

const PROFILE_FIELDS = ['full_name', 'dob', 'cibil_score', 'monthly_income', 'employment_type', 'employer', 'address_line', 'city', 'state', 'pincode'];
const Row = ({ to, icon, title, sub }) => <Link className="list-row" to={to}><span className="row-icon"><Icon name={icon} size={18} /></span><span className="grow">{title}{sub && <small>{sub}</small>}</span><Icon name="right" size={16} /></Link>;

export function Account() {
  const { user, profile, logout } = useAuth();
  const nav = useNavigate();
  const market = marketFor(user.currency), borrower = user.role === 'borrower';
  const complete = Math.round((PROFILE_FIELDS.filter((k) => profile?.[k] != null && profile[k] !== '').length / PROFILE_FIELDS.length) * 100);
  const initials = user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <div className="stack narrow">
      <PageHead title="Account" />
      <section className="card">
        <div className="person">
          <span className="avatar">{initials}</span>
          <div className="grow"><h2>{user.name}</h2><small className="muted">{user.email}</small><div><span className="tag open">{borrower ? 'Borrower' : 'Lender'} · {market.name}</span></div></div>
          {borrower && <Link className="btn soft small" to="/profile">Edit</Link>}
        </div>
        {borrower && <div className="completion"><div><span>Profile completion</span><b className="accent">{complete}%</b></div><div className="meter"><i style={{ width: `${complete}%` }} /></div></div>}
      </section>
      <section className="card trio">
        <Link to="/portfolio"><Icon name="file" size={26} />{borrower ? 'My loans' : 'My lending'}</Link>
        <Link to="/loans"><Icon name="live" size={26} />Live loans</Link>
        <Link to="/wallet"><Icon name="trend" size={26} />Transactions</Link>
      </section>
      <h2 className="group-title">Activity</h2>
      <section className="card list">
        <div className="list-row"><span className="row-icon"><Icon name="wallet" size={18} /></span><span className="grow"><small>Wallet balance</small><b><Amount value={user.walletBalance} currency={user.currency} /></b></span><Link className="btn soft small" to="/wallet"><Icon name="plus" size={14} />Add</Link></div>
        <Row to="/bank" icon="bank" title="Test bank account" sub="Link a fictional US bank" />
        <Row to="/bank" icon="shield" title="Ledger checkpoint" sub="Check and download a receipt" />
        <Row to="/calculator" icon="calculator" title="Calculator" />
      </section>
      <section className="card list danger"><button type="button" className="list-row" onClick={() => { logout(); nav('/login'); }}><span className="row-icon"><Icon name="logout" size={18} /></span><span className="grow">Sign out</span></button></section>
    </div>
  );
}

export const Bank = () => <div className="stack"><PageHead title="Bank & ledger" back="/account" /><WalletTools /></div>;

export function Calculator() {
  const { user } = useAuth();
  const market = marketFor(user?.currency), money = moneyIn(user?.currency);
  const [f, setF] = useState({ amount: String(market.suggested / 100), rate: '12', term: '12', frequency: 'monthly' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const amount = toMinor(f.amount), bps = Math.round(Number(f.rate) * 100), term = Number(f.term);
  const valid = Number.isSafeInteger(amount) && amount > 0 && f.rate !== '' && bps >= 0 && bps <= 6000 && Number.isInteger(term) && term >= 1 && term <= 360;
  const total = valid ? estimateRepayment(amount, { annual_rate_bps: bps, term_months: term, payment_frequency: f.frequency }) : 0;
  return (
    <div className="stack narrow">
      <PageHead title="Calculator" back="/" />
      <section className="card form">
        <div className="field"><label htmlFor="c-amount">Amount ({market.symbol})</label><input id="c-amount" inputMode="decimal" value={f.amount} onChange={set('amount')} /></div>
        <div className="row">
          <div className="field"><label htmlFor="c-rate">Interest (% per year)</label><input id="c-rate" type="number" min="0" max="60" step="0.1" value={f.rate} onChange={set('rate')} /></div>
          <div className="field"><label htmlFor="c-term">Term (months)</label><input id="c-term" type="number" min="1" max="360" value={f.term} onChange={set('term')} /></div>
        </div>
        <div className="field"><label htmlFor="c-frequency">Repayment</label><select id="c-frequency" value={f.frequency} onChange={set('frequency')}>{Object.entries(freqLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      </section>
      {valid ? (
        <section className="card" aria-live="polite">
          <small className="muted">Estimated total repayment</small>
          <div className="headline"><Amount value={total} currency={user?.currency} /></div>
          <dl className="summary"><div><dt>Amount</dt><dd>{money(amount)}</dd></div><div><dt>Interest</dt><dd className="good">{money(total - amount)}</dd></div></dl>
          <p className="muted small">An estimate if every payment is made on time. This demo doesn't collect interest yet.</p>
        </section>
      ) : <p className="field-error" role="alert">Enter an amount, a rate from 0 to 60% and a term from 1 to 360 months.</p>}
    </div>
  );
}
