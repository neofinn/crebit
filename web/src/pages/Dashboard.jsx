import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, moneyIn, toMinor } from '../api.js';
import { useAuth } from '../auth.jsx';
import { marketFor } from '../markets.js';
import { Amount, StatusTag } from '../components.jsx';
import { Icon } from '../icons.jsx';

const CATEGORIES = [
  ['Pay monthly', 'calendar', { frequency: 'monthly' }],
  ['Pay quarterly', 'clock', { frequency: 'quarterly' }],
  ['One payment', 'coins', { frequency: 'bullet' }],
  ['Filling fast', 'trend', { sort: 'filling' }],
];

function useDashboard(user) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    Promise.all([api('GET', '/api/portfolio'), api('GET', `/api/loans?status=open&currency=${user.currency}`)])
      .then(([portfolio, open]) => live && setData({ ...portfolio, open }), (e) => live && setError(e.message));
    return () => { live = false; };
  }, [user.id, user.currency]);
  return { data, error };
}

export function Dashboard() {
  const { user } = useAuth();
  const { data, error } = useDashboard(user);
  if (error) return <div className="error-box" role="alert">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;
  return user.role === 'lender' ? <Lender user={user} data={data} /> : <Borrower user={user} data={data} />;
}

function Lender({ user, data }) {
  const nav = useNavigate();
  const market = marketFor(user.currency), money = moneyIn(user.currency);
  const [raw, setRaw] = useState('');
  const budget = toMinor(raw), valid = /^\d+(\.\d{1,2})?$/.test(raw) && budget > 0;
  const active = data.commitments.filter((c) => c.status !== 'refunded');
  const lent = active.reduce((s, c) => s + c.amount, 0);
  const received = [...new Map(active.map((c) => [c.loan_id, c.loan_repaid])).values()].reduce((s, n) => s + n, 0);
  const held = active.reduce((s, c) => s + c.amount - c.amount_released, 0);
  return (
    <div className="stack">
      <section className="hero">
        <p>Hello, {user.name.split(' ')[0]}</p>
        <h1>{user.walletBalance > 0 ? 'Your money is ready to lend.' : 'Add money to start lending.'}</h1>
        <Link className="btn primary" to={user.walletBalance > 0 ? '/loans' : '/wallet'}>{user.walletBalance > 0 ? 'See live loans' : 'Add money'}</Link>
        <HeroArt />
      </section>

      <section>
        <h2 className="block-title">Start lending</h2>
        <div className="tiles">
          <Link className="tile green" to="/loans" state={{ select: 'all' }}><span className="tile-icon"><Icon name="file" /></span><span><small>Lend across</small>All live loans</span><Icon name="right" size={16} /></Link>
          <Link className="tile violet" to="/loans" state={{ filter: { sort: 'term' } }}><span className="tile-icon"><Icon name="calendar" /></span><span><small>Lend by</small>Shortest term</span><Icon name="right" size={16} /></Link>
        </div>
      </section>

      <section>
        <div className="block-row"><h2 className="block-title">Browse by type</h2><Link className="live-pill" to="/loans"><i />{data.open.length} {data.open.length === 1 ? 'loan' : 'loans'} live<Icon name="right" size={12} /></Link></div>
        <div className="categories">
          <Link to="/wallet"><span><Icon name="plus" size={26} /></span>Add money</Link>
          {CATEGORIES.map(([label, icon, filter]) => <Link key={label} to="/loans" state={{ filter }}><span><Icon name={icon} size={26} /></span>{label}</Link>)}
          <Link to="/calculator"><span><Icon name="calculator" size={26} /></span>Calculator</Link>
        </div>
      </section>

      <section>
        <h2 className="block-title">Repayments</h2>
        <div className="card">
          <small className="muted">Received this month</small>
          <div className="headline"><Amount value={data.receivedThisMonth} currency={user.currency} /></div>
          <details className="breakdown"><summary>View breakdown</summary>
            <dl className="summary">
              <div><dt>Lent in total</dt><dd>{money(lent)}</dd></div>
              <div><dt>Held in escrow</dt><dd>{money(held)}</dd></div>
              <div><dt>Principal received back</dt><dd className="good">{money(received)}</dd></div>
            </dl>
          </details>
          <Link className="dark-row" to="/portfolio"><span className="tile-icon"><Icon name="trend" /></span><span>Received vs lent<small>{money(received)} received • {money(lent)} lent</small></span><Icon name="right" size={16} /></Link>
        </div>
      </section>

      <section className="card">
        <h2>Spread your money <span className="accent">across several loans</span></h2>
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (valid) nav('/loans', { state: { select: 'all', budget } }); }}>
          <div className="field"><label htmlFor="budget">Total to lend ({market.symbol})</label><input id="budget" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="Enter an amount" /></div>
          <div className="chips">{market.quickLend.map((v) => <button type="button" key={v} onClick={() => setRaw(String(v / 100))}>{money(v)}</button>)}</div>
          <button className="btn primary wide" disabled={!valid || !data.open.length}>Get started</button>
        </form>
      </section>
    </div>
  );
}

function Borrower({ user, data }) {
  const { profile } = useAuth();
  const money = moneyIn(user.currency);
  const sum = (f) => data.loans.reduce((s, l) => s + f(l), 0);
  const ready = sum((l) => l.amount_funded - l.amount_disbursed);
  return (
    <div className="stack">
      <section className="hero">
        <p>Hello, {user.name.split(' ')[0]}</p>
        <h1>{ready > 0 ? `${money(ready)} is ready to draw.` : 'Need funds? Set your own terms.'}</h1>
        <Link className="btn primary" to={ready > 0 ? '/portfolio' : profile ? '/post' : '/profile'}>{ready > 0 ? 'View my loans' : profile ? 'Post a request' : 'Set up credit profile'}</Link>
        <HeroArt />
      </section>
      <section>
        <h2 className="block-title">Quick actions</h2>
        <div className="tiles">
          <Link className="tile green" to="/post"><span className="tile-icon"><Icon name="plus" /></span><span><small>Ask for</small>A new loan</span><Icon name="right" size={16} /></Link>
          <Link className="tile violet" to="/calculator"><span className="tile-icon"><Icon name="calculator" /></span><span><small>Work out</small>Repayments</span><Icon name="right" size={16} /></Link>
        </div>
      </section>
      <section>
        <h2 className="block-title">Overview</h2>
        <div className="card">
          <small className="muted">Principal left to repay</small>
          <div className="headline"><Amount value={sum((l) => l.amount_disbursed - l.amount_repaid)} currency={user.currency} /></div>
          <dl className="summary">
            <div><dt>Ready to draw</dt><dd className="good">{money(ready)}</dd></div>
            <div><dt>Drawn so far</dt><dd>{money(sum((l) => l.amount_disbursed))}</dd></div>
            <div><dt>Principal repaid</dt><dd>{money(sum((l) => l.amount_repaid))}</dd></div>
          </dl>
        </div>
      </section>
      {data.loans.length > 0 && (
        <section>
          <div className="block-row"><h2 className="block-title">Recent requests</h2><Link className="btn link" to="/portfolio">View all</Link></div>
          <div className="card list">{data.loans.slice(0, 3).map((l) => <Link className="list-row" key={l.id} to={`/loans/${l.id}`}><span className="grow">{l.title}<small>{money(l.amount_funded)} of {money(l.amount_requested)} funded</small></span><StatusTag status={l.status} /><Icon name="right" size={16} /></Link>)}</div>
        </section>
      )}
    </div>
  );
}

const HeroArt = () => (
  <svg className="hero-art" viewBox="0 0 160 130" aria-hidden="true">
    <g fill="none" stroke="#fff" strokeOpacity=".12"><circle cx="95" cy="65" r="60" /><circle cx="95" cy="65" r="42" /></g>
    <rect x="42" y="72" width="22" height="42" rx="5" fill="#0c5fa8" /><rect x="72" y="52" width="22" height="62" rx="5" fill="#1486dd" /><rect x="102" y="28" width="22" height="86" rx="5" fill="#62b8f7" />
    <circle cx="53" cy="55" r="10" fill="#ffc53d" /><circle cx="83" cy="35" r="10" fill="#ffc53d" /><circle cx="113" cy="11" r="10" fill="#ffc53d" />
  </svg>
);
