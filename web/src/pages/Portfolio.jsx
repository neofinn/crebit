import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, moneyIn, fmtRate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { StatusTag } from '../components.jsx';

export function Portfolio() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('GET', '/api/portfolio').then(setData).catch((e) => setErr(e.message)); }, [user?.id]);

  if (err) return <div className="error-box">{err}</div>;
  if (!data) return <p className="muted">Loading…</p>;

  const money = moneyIn(user.currency);

  if (user.role === 'lender') {
    const rows = data.commitments;
    const held = rows.reduce((s, c) => s + (c.status === "held" ? c.amount - c.amount_released : 0), 0);
    const released = rows.reduce((s, c) => s + c.amount_released, 0);
    const returned = rows.reduce((s, c) => s + c.amount_released, 0); // principal repaid is reflected in wallet ledger
    return (
      <div className="stack">
        <div className="heading-row"><div><h1>Your lending</h1><p>Every amount you've committed, and how much of it the borrower has drawn.</p></div></div>
        <div className="figures">
          <div className="figure"><div className="k">Committed in total</div><div className="v">{money(rows.reduce((s, c) => s + c.amount, 0))}</div></div>
          <div className="figure"><div className="k">Held in escrow</div><div className="v">{money(held)}</div></div>
          <div className="figure"><div className="k">Released to borrowers</div><div className="v">{money(released)}</div></div>
        </div>
        {rows.length === 0 ? (
          <div className="empty"><h3>You haven't lent yet</h3><p>Browse open requests and fund any part of one.</p><Link className="btn primary" to="/">See open requests</Link></div>
        ) : (
          <div className="sheet"><div className="sheet-body">
            <table>
              <thead><tr><th>Loan</th><th>Borrower</th><th className="r">Committed</th><th className="r">Released</th><th>Commitment</th><th>Loan</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td><Link to={`/loans/${c.loan_id}`}>{c.title}</Link><div className="muted" style={{ fontSize: 12 }}>{fmtRate(c.annual_rate_bps)} · {c.term_months} mo</div></td>
                    <td>{c.borrower_name}</td>
                    <td className="r num">{money(c.amount)}</td>
                    <td className="r num">{money(c.amount_released)}</td>
                    <td><span className={`tag ${c.status}`}>{c.status}</span></td>
                    <td><StatusTag status={c.loan_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div></div>
        )}
      </div>
    );
  }

  const loans = data.loans;
  return (
    <div className="stack">
      <div className="heading-row"><div><h1>Your loan requests</h1><p>Track how much of each request is funded, what you've drawn, and what's left to repay.</p></div></div>
      {loans.length === 0 ? (
        <div className="empty"><h3>No requests yet</h3><p>Post what you need and let lenders fund it.</p><Link className="btn primary" to="/post">Post a request</Link></div>
      ) : (
        <div className="sheet"><div className="sheet-body">
          <table>
            <thead><tr><th>Request</th><th className="r">Asked</th><th className="r">Funded</th><th className="r">Drawn</th><th>Status</th></tr></thead>
            <tbody>
              {loans.map((l) => (
                <tr key={l.id}>
                  <td><Link to={`/loans/${l.id}`}>{l.title}</Link><div className="muted" style={{ fontSize: 12 }}>{fmtRate(l.annual_rate_bps)} · {l.term_months} mo · {l.payment_frequency}</div></td>
                  <td className="r num">{money(l.amount_requested)}</td>
                  <td className="r num">{money(l.amount_funded)}</td>
                  <td className="r num">{money(l.amount_disbursed)}</td>
                  <td><StatusTag status={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div></div>
      )}
    </div>
  );
}
