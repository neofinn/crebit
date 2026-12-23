import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtRate, loanRef, moneyIn } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Amount, PageHead, StatusTag } from '../components.jsx';
import { Icon } from '../icons.jsx';

const CLOSED = ['closed', 'cancelled'];

/** One row per loan, however many times the lender added to it. */
function byLoan(commitments) {
  const loans = new Map();
  for (const c of commitments) {
    const l = loans.get(c.loan_id) ?? { id: c.loan_id, title: c.title, who: c.borrower_name, status: c.loan_status, bps: c.annual_rate_bps, term: c.term_months, invested: 0, released: 0, refunded: 0, back: c.loan_repaid };
    l.invested += c.amount; l.released += c.amount_released;
    if (c.status === 'refunded') l.refunded += c.amount - c.amount_released;
    loans.set(c.loan_id, l);
  }
  return [...loans.values()];
}

function Tabs({ value, onChange, counts }) {
  return <div className="segmented" role="group" aria-label="Show loans">{[['active', 'Active'], ['closed', 'Closed']].map(([k, label]) => <button type="button" key={k} aria-pressed={value === k} onClick={() => onChange(k)}>{label}<span>{counts[k]} {counts[k] === 1 ? 'loan' : 'loans'}</span></button>)}</div>;
}

function LoanRow({ loan, figures, currency }) {
  return (
    <Link className="holding" to={`/loans/${loan.id}`}>
      <div className="holding-head"><div><b>{loan.title}</b><small>{loanRef(loan.id)}{loan.who && ` · ${loan.who}`}</small></div><StatusTag status={loan.status} /><Icon name="right" size={16} /></div>
      <dl>{figures.map(([label, value, good]) => <div key={label}><dt>{label}</dt><dd className={good && value > 0 ? 'good' : ''}><Amount value={value} currency={currency} /></dd></div>)}</dl>
      <div className="holding-foot"><span>Interest: <b>{fmtRate(loan.bps)}</b></span><span>Term: <b>{loan.term} mo</b></span></div>
    </Link>
  );
}

export function Portfolio() {
  const { user } = useAuth();
  const [data, setData] = useState(null), [err, setErr] = useState(''), [tab, setTab] = useState('active');
  useEffect(() => { api('GET', '/api/portfolio').then(setData).catch((e) => setErr(e.message)); }, [user?.id]);
  if (err) return <div className="error-box" role="alert">{err}</div>;
  if (!data) return <p className="muted">Loading…</p>;

  const lender = user.role === 'lender', money = moneyIn(user.currency);
  const loans = lender ? byLoan(data.commitments) : data.loans.map((l) => ({ ...l, bps: l.annual_rate_bps, term: l.term_months }));
  const groups = { active: loans.filter((l) => !CLOSED.includes(l.status)), closed: loans.filter((l) => CLOSED.includes(l.status)) };
  const sum = (f) => loans.reduce((s, l) => s + f(l), 0);

  return (
    <div className="stack">
      <PageHead title={lender ? 'Portfolio' : 'My loans'} />
      {loans.length === 0 ? (
        <div className="empty"><h3>{lender ? "You haven't lent yet" : 'No requests yet'}</h3><p>{lender ? 'Your loans will show up here after you lend.' : 'Post what you need and let lenders fund it.'}</p><Link className="btn primary" to={lender ? '/loans' : '/post'}>{lender ? 'See live loans' : 'Post a request'}</Link></div>
      ) : (
        <>
          <section className="card">
            <h2>Overall {lender ? 'portfolio' : 'borrowing'}</h2>
            <div className="big-figures">
              <div><small>{lender ? 'Amount lent' : 'Amount drawn'}</small><Amount value={lender ? sum((l) => l.invested - l.refunded) : sum((l) => l.amount_disbursed)} currency={user.currency} /></div>
              <div className="good"><small>{lender ? 'Received back' : 'Principal repaid'}</small><Amount value={lender ? sum((l) => l.back) : sum((l) => l.amount_repaid)} currency={user.currency} /></div>
            </div>
            <dl className="summary">
              {lender ? <><div><dt>Held in escrow</dt><dd>{money(sum((l) => l.invested - l.refunded - l.released))}</dd></div><div><dt>Owed by borrowers</dt><dd>{money(sum((l) => l.released - l.back))}</dd></div></>
                : <><div><dt>Ready to draw</dt><dd>{money(sum((l) => l.amount_funded - l.amount_disbursed))}</dd></div><div><dt>Left to repay</dt><dd>{money(sum((l) => l.amount_disbursed - l.amount_repaid))}</dd></div></>}
            </dl>
            <p className="muted small">Principal only. This demo doesn't collect interest yet.</p>
          </section>
          <Tabs value={tab} onChange={setTab} counts={{ active: groups.active.length, closed: groups.closed.length }} />
          {groups[tab].length === 0 && <div className="empty"><h3>No {tab} loans</h3></div>}
          <div className="loan-grid">
            {groups[tab].map((l) => <LoanRow key={l.id} loan={l} currency={user.currency} figures={lender
              ? [['Lent', l.invested], l.refunded ? ['Refunded', l.refunded, true] : ['Received', l.back, true], ['Outstanding', l.released - l.back]]
              : [['Asked', l.amount_requested], ['Funded', l.amount_funded, true], ['Left to repay', l.amount_disbursed - l.amount_repaid]]} />)}
          </div>
        </>
      )}
    </div>
  );
}
