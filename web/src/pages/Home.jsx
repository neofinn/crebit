import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtRate, moneyIn } from '../api.js';
import { useAuth } from '../auth.jsx';
import { MoneyMap, STATUS, Track } from '../components.jsx';

const WALLET = ['free', 'offer'];
const DONE = ['closed', 'cancelled'];
const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0);

/** One entry per loan, however many times the lender added to it. */
function lent(commitments) {
  const loans = new Map();
  for (const c of commitments) {
    const l = loans.get(c.loan_id) ?? { id: c.loan_id, title: c.title, who: c.borrower_name, status: c.loan_status, bps: c.annual_rate_bps, held: 0, out: -c.loan_repaid, back: c.loan_repaid, refunded: 0 };
    if (c.status === 'held') l.held += c.amount - c.amount_released;
    if (c.status === 'refunded') l.refunded += c.amount;
    l.out += c.amount_released;
    loans.set(c.loan_id, l);
  }
  return [...loans.values()];
}
const borrowed = (rows) => rows.map((l) => ({
  id: l.id, title: l.title, status: l.status, bps: l.annual_rate_bps, back: l.amount_repaid, refunded: 0,
  open: DONE.includes(l.status) ? 0 : l.amount_requested - l.amount_funded, held: l.amount_funded - l.amount_disbursed, out: l.amount_disbursed - l.amount_repaid,
}));

const done = (l, money) => (l.status === 'cancelled' ? (l.refunded ? `Cancelled. ${money(l.refunded)} returned to you.` : 'Cancelled.') : `Repaid. ${money(l.back)} of principal returned.`);

export function Home() {
  const { user, profile, refresh } = useAuth();
  const [data, setData] = useState(null), [error, setError] = useState(''), [only, setOnly] = useState(null);
  useEffect(() => { refresh(); }, [user.id]); // an order may have traded since the wallet was last read
  useEffect(() => { let live = true; api('GET', '/api/portfolio').then((d) => live && setData(d), (e) => live && setError(e.message)); return () => { live = false; }; }, [user.id]);
  if (error) return <p className="error-box" role="alert">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;

  const lender = user.role === 'lender', money = moneyIn(user.currency);
  const loans = lender ? lent(data.commitments) : borrowed(data.loans);
  const total = (k) => sum(loans, (l) => l[k]);
  const parts = lender ? [
    { key: 'free', label: 'Free to lend', value: user.available, note: 'In your wallet' },
    ...(user.onOffer > 0 ? [{ key: 'offer', label: 'On offer', value: user.onOffer, note: 'Your orders in the market' }] : []),
    { key: 'held', label: 'Waiting in escrow', value: total('held'), note: "Borrowers haven't drawn it yet" },
    { key: 'out', label: 'With borrowers', value: total('out'), note: data.receivedThisMonth > 0 ? `${money(data.receivedThisMonth)} came back this month` : 'Nothing back yet this month' },
  ] : [
    { key: 'open', label: 'Still being raised', value: total('open'), note: 'Lenders can add to this' },
    { key: 'held', label: 'Ready to draw', value: total('held'), note: 'Waiting for you in escrow' },
    { key: 'out', label: 'To repay', value: total('out'), note: `${money(user.available)} in your wallet` },
  ];
  const active = loans.filter((l) => !DONE.includes(l.status)), finished = loans.filter((l) => DONE.includes(l.status));
  const shown = only && !WALLET.includes(only) ? active.filter((l) => l[only] > 0) : active;
  const picked = parts.find((p) => p.key === only);

  return (
    <div className="home">
      <section>
        <h1>{lender ? `You have ${money(sum(parts, (p) => p.value))} in Crebit` : total('held') > 0 ? `${money(total('held'))} is ready for you` : total('out') > 0 ? `You have ${money(total('out'))} to repay` : 'Borrow on your own terms'}</h1>
        <MoneyMap parts={parts} currency={user.currency} selected={only} onSelect={setOnly} />
        <div className="home-actions">
          <Link className="btn" to={lender || profile ? '/market' : '/profile'}>{lender ? 'Lend in the market' : profile ? 'Bid for a loan' : 'Set up your credit profile'}</Link>
          <Link className="text-link" to="/wallet">Add or withdraw money</Link>
        </div>
      </section>
      <section>
        <h2>{only === 'free' ? 'This money is in your wallet' : only === 'offer' ? 'This money is on offer in the market' : picked ? picked.label : lender ? 'People you lent to' : 'Your loans'}</h2>
        {only === 'offer' ? <p>It stays yours until a borrower's bid matches. <Link to="/market">See or cancel your orders</Link>.</p> : only === 'free' ? <p>Lend it whenever you like, or <Link to="/wallet">withdraw it</Link>.</p> : shown.length === 0 ? <p className="muted">{active.length ? 'Nothing here right now.' : lender ? "You haven't lent to anyone yet." : "You haven't asked for a loan yet."}</p> : (
          <ul className="rows">{shown.map((l) => (
            <li key={l.id}><Link className="holding" to={`/loans/${l.id}`}>
              <span className="holding-top"><b>{lender ? l.who : l.title}</b><span>{lender ? fmtRate(l.bps) : STATUS[l.status]}</span></span>
              {lender && <small>{l.title}</small>}
              <Track currency={user.currency} parts={(lender
                ? [{ key: 'held', label: 'In escrow', value: l.held }, { key: 'out', label: 'With them', value: l.out }, { key: 'back', label: 'Back to you', value: l.back }]
                : [{ key: 'open', label: 'Being raised', value: l.open }, { key: 'held', label: 'Ready to draw', value: l.held }, { key: 'out', label: 'To repay', value: l.out }, { key: 'back', label: 'Repaid', value: l.back }]).filter((p) => p.value > 0)} />
            </Link></li>
          ))}</ul>
        )}
        {finished.length > 0 && !only && <details className="finished"><summary>{finished.length} finished</summary><ul className="rows">{finished.map((l) => <li key={l.id}><Link className="line" to={`/loans/${l.id}`}><span className="grow">{l.title}<small>{done(l, money)}</small></span></Link></li>)}</ul></details>}
      </section>
    </div>
  );
}
