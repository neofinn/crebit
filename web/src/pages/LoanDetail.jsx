import { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, moneyIn, fmtRate, toMinor } from '../api.js';
import { marketFor } from '../markets.js';
import { useAuth } from '../auth.jsx';
import { estimateRepayment } from '../returns.js';
import { Pledge, parsePledge } from '../board/Pledge.jsx';
import '../board/board.css';
import { EscrowBar, PageHead, STATUS, firstName } from '../components.jsx';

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
  const [raw, setRaw] = useState('');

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

  const active = ['open', 'funded', 'disbursed'].includes(loan.status);
  const pledge = parsePledge(raw), okPledge = pledge > 0 && pledge <= gap, short = pledge - (user?.walletBalance ?? 0);
  const [first] = loan.schedule;

  return (
    <div className="loan">
      <PageHead back={isBorrower ? '/' : '/lend'} backLabel={isBorrower ? 'My money' : 'Everyone'} title={loan.title}
        sub={`${isBorrower ? 'You' : loan.borrower_name} asked for ${money(loan.amount_requested)} at ${fmtRate(loan.annual_rate_bps)}, repaid ${loan.payment_frequency === 'bullet' ? 'in one payment' : loan.payment_frequency} over ${loan.term_months} months.`} />
      <EscrowBar loan={loan} />
      <p className="state">{STATUS[loan.status]}{loan.disbursed_at && active ? `, first drawn ${loan.disbursed_at.slice(0, 10)}` : ''}</p>
      {err && <div className="error-box" role="alert">{err}</div>}
      {msg && <div className="success-box" role="status">{msg}</div>}

      <div className="loan-columns">
        <div className="loan-main">
          {canFund && (
            <form className="act" onSubmit={(e) => { e.preventDefault(); if (okPledge && short <= 0) act(async () => { await api('POST', `/api/loans/${loan.id}/fund`, { amount: pledge }); setRaw(''); }, `${money(pledge)} lent. It waits in escrow until ${firstName(loan.borrower_name)} draws it.`); }}>
              <h2>Lend to {firstName(loan.borrower_name)}</h2>
              <Pledge gap={gap} currency={loan.currency} label={loan.title} value={raw} onChange={setRaw} disabled={busy} />
              {okPledge && <p>If it's all repaid on time, about <b>{money(estimateRepayment(pledge, loan))}</b> with interest. This demo doesn't collect interest yet, so only the amount lent comes back.</p>}
              {okPledge && short > 0 ? <p>You need {money(short)} more. <Link to="/wallet">Add money</Link></p> : <button className="btn" disabled={busy || !okPledge}>{busy ? 'Working…' : okPledge ? `Lend ${money(pledge)}` : 'Lend'}</button>}
            </form>
          )}
          {canDisburse && <section className="act held"><h2>{money(held)} is ready to draw</h2><p>Take some now, or wait until everything is raised.</p><DisburseForm loan={loan} held={held} busy={busy} onDisburse={(amount, destination) => act(() => api('POST', `/api/loans/${loan.id}/disburse`, { amount, destination }), 'Demo draw recorded. No real money moved.')} /></section>}
          {canSettle && <section className="act"><h2>{money(outstanding)} to repay</h2><p>Whatever you repay goes back to your lenders, in proportion to what they lent. It comes from your wallet.</p><SettleForm currency={loan.currency} outstanding={outstanding} busy={busy} onSettle={(amount) => act(() => api('POST', `/api/loans/${loan.id}/settle`, { amount }), 'Repayment sent to lenders.')} /></section>}
          {isBorrower && active && held === 0 && gap > 0 && <p>Nothing is waiting in escrow right now. You can draw once lenders add more.</p>}
          {isLender && user.currency !== loan.currency && <p>This loan is in {market.name}. You can only lend in your own currency.</p>}
          {isLender && gap <= 0 && active && <p>This loan is fully funded.</p>}
          {!user && gap > 0 && active && <Link className="btn" to="/login">Sign in to lend</Link>}
          {loan.purpose && <section><h2>{isBorrower ? 'What you told lenders' : `In ${firstName(loan.borrower_name)}'s words`}</h2><p className="words">{loan.purpose}</p></section>}
          <section><h2>Lenders</h2>{loan.commitments.length === 0 ? <p className="muted">Nobody has lent yet.</p> : <ul className="rows">{loan.commitments.map((c) => <li className="line" key={c.id}><span className="grow">{c.lender_id === user?.id ? 'You' : user ? c.lender_name : `Lender ${c.lender_id}`}<small>{c.status === 'refunded' ? 'Returned' : c.amount_released === 0 ? 'Waiting in escrow' : c.amount_released === c.amount ? 'Drawn' : `${money(c.amount_released)} drawn so far`}</small></span><b>{money(c.amount)}</b></li>)}</ul>}</section>
        </div>
        <aside>
          <h2>{isBorrower ? 'What lenders see' : `About ${firstName(loan.borrower_name)}`}</h2>
          <dl className="facts">
            <div><dt>{market.score}</dt><dd>{loan.cibil_score ?? 'Not given'}</dd></div>
            {user && <div><dt>Monthly income</dt><dd>{loan.monthly_income != null ? money(loan.monthly_income) : 'Not given'}</dd></div>}
            <div><dt>Work</dt><dd>{EMPLOYMENT[loan.employment_type] ?? 'Not given'}</dd></div>
            <div><dt>Lives in</dt><dd>{loan.city}, {loan.state}</dd></div>
          </dl>
          <p className="muted">Self-reported. Crebit hasn't checked it.</p>
          {first && <details><summary>Repayment plan: {money(first.amount)}{loan.schedule.length > 1 ? ` × ${loan.schedule.length}` : ' once'}</summary><p className="muted">An illustration for {loan.amount_disbursed > 0 ? 'the amount drawn' : 'the full amount'}.</p><ol className="plan">{loan.schedule.map((s) => <li key={s.n}><span>Month {s.dueMonth}</span><b>{money(s.amount)}</b></li>)}</ol></details>}
          {loan.disbursements.length > 0 && <details><summary>{loan.disbursements.length} {loan.disbursements.length === 1 ? 'draw' : 'draws'}</summary><ol className="plan">{loan.disbursements.map((d) => <li key={d.id}><span>{d.created_at.slice(0, 10)}</span><b>{money(d.amount)}</b></li>)}</ol></details>}
          {canCancel && <button className="text-link leave" disabled={busy} onClick={() => { if (!cancelling) return setCancelling(true); setCancelling(false); act(() => api('POST', `/api/loans/${loan.id}/cancel`), 'Request cancelled and held funds returned to lenders.'); }}>{cancelling ? 'Tap again to cancel this request' : 'Cancel this request'}</button>}
        </aside>
      </div>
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
      <button className="btn" disabled={busy} style={{ justifySelf: 'start' }}>{busy ? 'Working…' : all ? `Draw all ${money(held)}` : 'Draw this amount'}</button>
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
