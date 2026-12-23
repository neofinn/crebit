import { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, moneyIn, fmtRate, freqLabel, loanRef, toMinor } from '../api.js';
import { marketFor } from '../markets.js';
import { useAuth } from '../auth.jsx';
import { estimateRepayment } from '../returns.js';
import { Icon } from '../icons.jsx';
import { EscrowBar, PageHead, StatusTag } from '../components.jsx';

const EMPLOYMENT = { salaried: 'Salaried', self_employed: 'Self-employed', business: 'Business owner', student: 'Student', other: 'Other' };

function AmtInput({ currency, value, onChange, placeholder, max }) {
  return (
    <div className="field">
      <label>Amount ({marketFor(currency).symbol})</label>
      <input type="number" min="0.01" step="0.01" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} max={max} />
    </div>
  );
}

export function LoanDetail() {
  const { id } = useParams();
  const { user, refresh } = useAuth();
  const [loan, setLoan] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(() => api('GET', `/api/loans/${id}`).then(setLoan).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load, user?.id]);

  async function act(fn, okMsg) {
    setErr(''); setMsg(''); setBusy(true);
    try { await fn(); setMsg(okMsg); await Promise.all([load(), refresh()]); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  if (!loan) return err ? <div className="error-box">{err}</div> : <p className="muted">Loading…</p>;

  const money = moneyIn(loan.currency);
  const market = marketFor(loan.currency);
  const isBorrower = user?.id === loan.borrower_id;
  const isLender = user?.role === 'lender';
  const gap = loan.amount_requested - loan.amount_funded;
  const held = (loan.commitments || []).filter((c) => c.status === 'held').reduce((s, c) => s + (c.amount - c.amount_released), 0);
  const canFund = isLender && user.currency === loan.currency && ['open', 'disbursed'].includes(loan.status) && gap > 0;
  const canDisburse = isBorrower && ['open', 'funded', 'disbursed'].includes(loan.status) && held > 0;
  const outstanding = (loan.commitments || []).reduce((s, c) => s + c.amount_released, 0)
    - (loan.payments || []).filter((p) => p.kind === 'settlement').reduce((s, p) => s + p.amount, 0);
  const canSettle = isBorrower && ['disbursed','funded'].includes(loan.status) && outstanding > 0;
  const canCancel = isBorrower && ['open','funded'].includes(loan.status) && loan.amount_disbursed === 0;

  const section = (icon, title, body, open = false) => <details className="accordion" open={open}><summary><Icon name={icon} />{title}</summary><div>{body}</div></details>;
  const facts = (rows) => <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
  const example = Math.min(gap, market.quickLend[0]);

  return (
    <div className="stack narrow">
      <PageHead title={isBorrower ? 'Your loan' : 'Borrower details'} back={isBorrower ? '/portfolio' : '/loans'} />
      <div className="loan-title"><div><h2>{loan.title}</h2><p className="muted">{loan.borrower_name} · {loan.city}, {loan.state}</p><small className="muted">Loan ID: {loanRef(loan.id)}</small></div><StatusTag status={loan.status} /></div>

      <section className="card">
        <dl className="loan-facts three">
          <div><dt>Loan amount</dt><dd>{money(loan.amount_requested)}</dd></div>
          <div><dt>Interest</dt><dd className="good">{fmtRate(loan.annual_rate_bps)}</dd></div>
          <div><dt>Term</dt><dd>{loan.term_months} months</dd></div>
        </dl>
        <EscrowBar loan={loan} />
        <div className="range-ends"><span>Already funded: <b>{money(loan.amount_funded)}</b></span><span>Available to fund: <b>{money(gap)}</b></span></div>
      </section>

      {err && <div className="error-box" role="alert">{err}</div>}
      {msg && <div className="success-box" role="status">{msg}</div>}

      {canDisburse && (
        <section className="card">
          <h2>Draw funds</h2>
          <p className="muted small">{money(held)} is held for you in escrow. Take some now, or wait until the full amount is funded.</p>
          <DisburseForm loan={loan} held={held} busy={busy} onDisburse={(amount, destination) => act(() => api('POST', `/api/loans/${loan.id}/disburse`, { amount, destination }), 'Demo draw recorded. No real money moved.')} />
        </section>
      )}
      {isBorrower && held === 0 && loan.amount_disbursed === 0 && loan.status === 'open' && <p className="muted">No money is held yet. Lenders need to fund your request before you can draw.</p>}
      {isBorrower && loan.amount_disbursed > 0 && gap > 0 && !canDisburse && loan.status !== 'closed' && <p className="muted">You've drawn everything held so far. You can draw more once lenders fund the remaining {money(gap)}.</p>}
      {canSettle && (
        <section className="card">
          <h2>Repay principal</h2>
          <p className="muted small">Outstanding principal: <b>{money(outstanding)}</b>. It goes back to your lenders in proportion to what they lent.</p>
          <SettleForm currency={loan.currency} outstanding={outstanding} busy={busy} onSettle={(amount) => act(() => api('POST', `/api/loans/${loan.id}/settle`, { amount }), 'Repayment sent to lenders.')} />
        </section>
      )}

      {canFund && (
        <section>
          <h2 className="block-title">See how your money can grow</h2>
          <div className="grow-cards"><div className="card"><b>Lend</b><p><span className="accent">{money(example)}</span> in this loan</p></div><Icon name="right" /><div className="card"><b>Get back</b><p>about <span className="good">{money(estimateRepayment(example, loan))}</span> in {loan.term_months} months</p></div></div>
          <p className="note"><b>Note:</b> This is an estimate and assumes every payment is made on time. This demo doesn't collect interest yet, so only the amount lent is paid back.</p>
        </section>
      )}
      {isLender && user.currency !== loan.currency && <p className="muted">This loan is in {market.name}. You can only fund loans in your own currency.</p>}
      {isLender && gap <= 0 && ['open', 'funded'].includes(loan.status) && <p className="muted">This request is fully funded.</p>}

      {section('file', 'Loan details', facts([
        ['Purpose', loan.purpose || 'Not stated'], ['Loan amount', money(loan.amount_requested)], ['Drawn by borrower', money(loan.amount_disbursed)],
        ['Term', `${loan.term_months} months`], ['Repayment', freqLabel[loan.payment_frequency]], ['Interest', fmtRate(loan.annual_rate_bps)],
      ]), true)}
      {section('account', 'Borrower profile', <>{facts([
        ['Name', loan.borrower_name], ['Location', `${loan.city}, ${loan.state}`], [market.score, loan.cibil_score ?? 'Not provided'],
        ['Employment', EMPLOYMENT[loan.employment_type] ?? 'Not stated'], ...(user ? [['Monthly income', loan.monthly_income != null ? money(loan.monthly_income) : 'Not provided']] : []),
      ])}<p className="muted small pad">Reported by the borrower. Crebit has not checked it.</p></>)}
      {section('coins', `Lenders (${loan.commitments.length})`, loan.commitments.length === 0 ? <p className="muted pad">No lenders yet.</p> : (
        <table>
          <thead><tr><th>Lender</th><th className="r">Committed</th><th className="r">Released</th><th>Status</th></tr></thead>
          <tbody>{loan.commitments.map((c) => <tr key={c.id}><td>{isLender || isBorrower ? c.lender_name : 'Lender #' + c.lender_id}</td><td className="r num">{money(c.amount)}</td><td className="r num">{money(c.amount_released)}</td><td><span className={`tag ${c.status}`}>{c.status}</span></td></tr>)}</tbody>
        </table>
      ))}
      {loan.disbursements.length > 0 && section('trend', 'Draws', <table><thead><tr><th>Date</th><th className="r">Amount</th></tr></thead><tbody>{loan.disbursements.map((d) => <tr key={d.id}><td>{d.created_at}</td><td className="r num">{money(d.amount)}</td></tr>)}</tbody></table>)}
      {section('calendar', 'Repayment schedule', <><p className="muted small pad">Illustration based on {loan.amount_disbursed > 0 ? 'the amount drawn' : 'the full requested amount'}.</p><table><thead><tr><th>#</th><th className="r">Due (month)</th><th className="r">Payment</th></tr></thead><tbody>{loan.schedule.map((s) => <tr key={s.n}><td>{s.n}</td><td className="r">{s.dueMonth}</td><td className="r num">{money(s.amount)}</td></tr>)}</tbody></table></>)}

      {canCancel && <button className="btn ghost" disabled={busy} onClick={() => { if (!cancelling) return setCancelling(true); setCancelling(false); act(() => api('POST', `/api/loans/${loan.id}/cancel`), 'Request cancelled and held funds returned to lenders.'); }}>{cancelling ? 'Tap again to cancel this request' : 'Cancel request & return held funds'}</button>}
      {canFund && <div className="action-bar"><Link className="btn primary wide" to="/loans" state={{ select: [loan.id], confirm: true }}>Lend to this borrower</Link></div>}
      {!user && gap > 0 && ['open', 'disbursed'].includes(loan.status) && <div className="action-bar"><Link className="btn primary wide" to="/login">Sign in to lend</Link></div>}
    </div>
  );
}

function DisburseForm({ loan, held, busy, onDisburse }) {
  const money = moneyIn(loan.currency);
  const [amt, setAmt] = useState('');
  const [dest, setDest] = useState('');
  const all = !amt;
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onDisburse(all ? null : toMinor(amt), dest); setAmt(''); }}>
      <div className="row">
        <div className="field">
          <label>Amount to draw ({marketFor(loan.currency).symbol})</label>
          <input type="number" min="1" max={held / 100} value={amt} onChange={(e) => setAmt(e.target.value)} placeholder={`All held — ${held / 100}`} />
          <span className="hint">Leave blank to draw everything held ({money(held)}).</span>
        </div>
        <div className="field">
          <label>Demo destination</label>
          <select required value={dest} onChange={(e) => setDest(e.target.value)}><option value="">Choose destination</option><option>Demo account</option></select>
        </div>
      </div>
      <button className="btn primary" disabled={busy} style={{ justifySelf: 'start' }}>{busy ? 'Working…' : all ? `Draw all ${money(held)}` : 'Draw this amount'}</button>
    </form>
  );
}

function SettleForm({ currency, outstanding, busy, onSettle }) {
  const [amt, setAmt] = useState('');
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onSettle(amt ? toMinor(amt) : null); setAmt(''); }}>
      <div className="row" style={{ alignItems: 'end' }}>
        <AmtInput currency={currency} value={amt} onChange={setAmt} placeholder={`All — ${outstanding / 100}`} max={outstanding / 100} />
        <button type="button" className="btn ghost" style={{ height: 42 }} onClick={() => setAmt(String(outstanding / 100))}>Pay full outstanding</button>
      </div>
      <button className="btn" disabled={busy} style={{ justifySelf: 'start' }}>{busy ? 'Working…' : 'Repay from wallet'}</button>
    </form>
  );
}
