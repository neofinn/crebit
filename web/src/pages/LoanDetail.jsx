import { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, moneyIn, fmtRate, freqLabel, toMinor } from '../api.js';
import { marketFor } from '../markets.js';
import { useAuth } from '../auth.jsx';
import { EscrowBar, StatusTag } from '../components.jsx';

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

  return (
    <div className="stack">
      <Link to="/" className="muted" style={{ fontSize: 14, textDecoration: 'none' }}>← Marketplace</Link>
      <div className="sheet">
        <div className="sheet-head">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <h1 style={{ marginBottom: 6 }}>{loan.title}</h1>
              <p className="muted">{loan.borrower_name} · {loan.city}, {loan.state} · Self-reported {market.scoreText} {loan.cibil_score ?? '—'} · {loan.employment_type || 'employment not stated'}</p>
            </div>
            <StatusTag status={loan.status} />
          </div>
          {user && <p className="muted">Self-reported monthly income: {loan.monthly_income != null ? money(loan.monthly_income) : "Not provided"}</p>}
          {loan.purpose && <p style={{ marginTop: 14, maxWidth: '62ch' }}>{loan.purpose}</p>}
          <div style={{ marginTop: 22 }}><EscrowBar loan={loan} /></div>
        </div>
        <div className="sheet-body">
          <div className="figures">
            <div className="figure"><div className="k">Requested</div><div className="v">{money(loan.amount_requested)}</div></div>
            <div className="figure"><div className="k">Funded</div><div className="v">{money(loan.amount_funded)}</div></div>
            <div className="figure"><div className="k">Drawn by borrower</div><div className="v">{money(loan.amount_disbursed)}</div></div>
            <div className="figure"><div className="k">Rate · term · repayment</div><div className="v small">{fmtRate(loan.annual_rate_bps)} · {loan.term_months} mo · {loan.payment_frequency}</div></div>
          </div>

          {err && <div className="error-box">{err}</div>}
          {msg && <div className="success-box">{msg}</div>}

          {/* ---------- Lender: fund ---------- */}
          {canFund && (
            <div className="panel">
              <h3>Lend to this borrower</h3>
              <p className="muted" style={{ marginBottom: 14, fontSize: 14 }}>
                {money(gap)} still needed. You can fund any amount up to the gap. Your money leaves your wallet now and is held in escrow by Crebit, acting as the bank, until the borrower draws it. If the borrower cancels before drawing, it comes back to you.
              </p>
              <FundForm loan={loan} gap={gap} busy={busy} onFund={(amt) => act(() => api('POST', `/api/loans/${loan.id}/fund`, { amount: amt }), 'Funds are now held in escrow for this loan.')} />
            </div>
          )}
          {isLender && gap <= 0 && ['open', 'funded'].includes(loan.status) && <p className="muted">This request is fully funded.</p>}
          {isLender && user.currency !== loan.currency && <p className="muted">This loan is in {market.name}. You can only fund loans in your own currency.</p>}
          {!user && gap > 0 && loan.status !== 'cancelled' && <p><Link to="/login">Sign in to fund this request</Link></p>}
          {/* ---------- Borrower: disburse ---------- */}
          {canDisburse && (
            <div className="panel" style={{ borderColor: 'var(--mint)' }}>
              <h3>Draw funds</h3>
              <p className="muted" style={{ marginBottom: 14, fontSize: 14 }}>
                {money(held)} is held for you in escrow. Take some now or wait until the full amount is funded. Your schedule preview uses the amount drawn.
              </p>
              <DisburseForm loan={loan} held={held} busy={busy} onDisburse={(amount, destination) => act(() => api('POST', `/api/loans/${loan.id}/disburse`, { amount, destination }), 'Demo draw recorded. No real money moved.')} />
            </div>
          )}
          {isBorrower && held === 0 && loan.amount_disbursed === 0 && loan.status === 'open' && (
            <p className="muted">No money is held yet. Lenders need to fund your request before you can draw. <Link to="/">View the marketplace</Link></p>
          )}
          {isBorrower && loan.amount_disbursed > 0 && gap > 0 && !canDisburse && (
            <p className="muted">You've drawn everything held so far. More can be disbursed once more lenders fund the remaining {money(gap)}.</p>
          )}

          {/* ---------- Borrower: settle ---------- */}
          {canSettle && (
            <div className="panel">
              <h3>Repay principal</h3>
              <p className="muted" style={{ marginBottom: 14, fontSize: 14 }}>Outstanding principal: <b className="num">{money(outstanding)}</b>. Repayments go back to the lenders who released funds, in proportion to what they lent.</p>
              <SettleForm currency={loan.currency} outstanding={outstanding} busy={busy} onSettle={(amount) => act(() => api('POST', `/api/loans/${loan.id}/settle`, { amount }), 'Repayment sent to lenders.')} />
            </div>
          )}

          {canCancel && (
            <div>
              <button className="btn ghost small" disabled={busy} onClick={() => act(() => api('POST', `/api/loans/${loan.id}/cancel`), 'Request cancelled and held funds returned to lenders.')}>Cancel request & return held funds</button>
            </div>
          )}
        </div>
      </div>

      <div className="split">
        <div className="sheet">
          <div className="sheet-body">
            <div>
              <div className="section-title">Lenders ({loan.commitments.length})</div>
              {loan.commitments.length === 0 ? <p className="muted">No lenders yet.</p> : (
                <table>
                  <thead><tr><th>Lender</th><th className="r">Committed</th><th className="r">Released</th><th>Status</th></tr></thead>
                  <tbody>
                    {loan.commitments.map((c) => (
                      <tr key={c.id}>
                        <td>{isLender || isBorrower ? c.lender_name : 'Lender #' + c.lender_id}</td>
                        <td className="r num">{money(c.amount)}</td>
                        <td className="r num">{money(c.amount_released)}</td>
                        <td><span className={`tag ${c.status}`}>{c.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {loan.disbursements.length > 0 && (
              <div>
                <div className="section-title">Disbursements</div>
                <table>
                  <thead><tr><th>Date</th><th className="r">Amount</th></tr></thead>
                  <tbody>
                    {loan.disbursements.map((d) => (
                      <tr key={d.id}><td>{d.created_at}</td><td className="r num">{money(d.amount)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <h3>Repayment schedule</h3>
          <p className="muted" style={{ fontSize: 13, marginBottom: 12 }}>Based on {loan.amount_disbursed > 0 ? 'the amount drawn' : 'the full requested amount'}. {freqLabel[loan.payment_frequency]}.</p>
          <table>
            <thead><tr><th>#</th><th className="r">Due (month)</th><th className="r">Payment</th></tr></thead>
            <tbody>
              {loan.schedule.map((s) => (
                <tr key={s.n}><td>{s.n}</td><td className="r">{s.dueMonth}</td><td className="r num">{money(s.amount)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function FundForm({ loan, gap, busy, onFund }) {
  const money = moneyIn(loan.currency);
  const [amt, setAmt] = useState('');
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onFund(toMinor(amt)); setAmt(''); }}>
      <div className="row" style={{ alignItems: 'end' }}>
        <AmtInput currency={loan.currency} value={amt} onChange={setAmt} placeholder={`Up to ${gap / 100}`} max={gap / 100} />
        <button type="button" className="btn ghost" style={{ height: 42 }} onClick={() => setAmt(String(gap / 100))}>Fill the gap ({money(gap)})</button>
      </div>
      <button className="btn primary" disabled={busy || !amt} style={{ justifySelf: 'start' }}>{busy ? 'Working…' : 'Fund this amount'}</button>
    </form>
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
