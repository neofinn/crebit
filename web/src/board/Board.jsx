import { useEffect, useRef, useState } from 'react';
import { fmtRate, moneyIn } from '../api.js';
import { marketFor } from '../markets.js';
import { estimateRepayment } from '../returns.js';
import { remainingTerm } from './terms.js';
import { Pledge, parsePledge } from './Pledge.jsx';
import './board.css';

const gapOf = (l) => l.amount_requested - l.amount_funded;
const ORDER = {
  newest: ['newest', (a, b) => b.id - a.id],
  rate: ['highest interest', (a, b) => b.annual_rate_bps - a.annual_rate_bps],
  term: ['shortest', (a, b) => a.term_months - b.term_months],
  close: ['closest to their goal', (a, b) => gapOf(a) / a.amount_requested - gapOf(b) / b.amount_requested],
};
const REPAY = { all: 'any way', monthly: 'monthly', quarterly: 'quarterly', bullet: 'all at the end' };
const HOW = { monthly: 'monthly', quarterly: 'every quarter', bullet: 'in one payment' };

function Need({ loan, title, canLend, value, onChange }) {
  const money = moneyIn(loan.currency), gap = gapOf(loan);
  return (
    <article className="need">
      <h2>{loan.borrower_name} needs <b>{money(gap)}</b>{loan.amount_funded > 0 && ' more'} for {title(loan)}</h2>
      <p>Pays {fmtRate(loan.annual_rate_bps)}, {HOW[loan.payment_frequency]}. {remainingTerm(loan).replace(/\bmo\b/, 'months')} to repay. {loan.cibil_score != null && <>{marketFor(loan.currency).score} {loan.cibil_score}. </>}{loan.city}.</p>
      {canLend ? <Pledge gap={gap} currency={loan.currency} label={loan.title} value={value} onChange={onChange} />
        : <div className="progress"><i style={{ width: `${(100 * loan.amount_funded) / loan.amount_requested}%` }} /></div>}
      <small>{loan.amount_funded > 0 ? `${money(loan.amount_funded)} of ${money(loan.amount_requested)} already lent` : 'Nobody has lent yet. Be the first.'}</small>
    </article>
  );
}

/** Everyone who still needs money. Fill in as many as you like, then review and lend in one go. */
export function Board({ loans, user, onLend, detail, addMoney = null, signIn = null, onReload, loading = false, loadError = '' }) {
  const [pledges, setPledges] = useState({}), [order, setOrder] = useState('newest'), [repay, setRepay] = useState('all');
  const [split, setSplit] = useState(''), [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const sheet = useRef(null), lock = useRef(false);
  const open = loans.filter((l) => ['open', 'disbursed'].includes(l.status) && gapOf(l) > 0);
  const shown = open.filter((l) => repay === 'all' || l.payment_frequency === repay).sort(ORDER[order][1]);
  const canLend = (l) => user?.role === 'lender' && l.currency === user.currency && l.borrower_id !== user.id;
  const lendable = shown.filter(canLend);
  // Pledges stay visible in the tray even when the list is narrowed, so nothing is lent unseen.
  const picked = open.filter((l) => canLend(l) && pledges[l.id]).map((l) => ({ loan: l, amount: parsePledge(pledges[l.id]), gap: gapOf(l) }));
  const valid = picked.length > 0 && picked.length <= 100 && picked.every((p) => p.amount > 0 && p.amount <= p.gap);
  const total = picked.reduce((s, p) => s + p.amount, 0);
  const money = moneyIn(user?.currency), market = marketFor(user?.currency), short = total - (user?.walletBalance ?? 0);
  const set = (id, raw) => { setMessage(''); setPledges((old) => ({ ...old, [id]: raw })); };
  useEffect(() => { if (!picked.length && sheet.current?.open) sheet.current.close(); }, [picked.length]);

  function share(e) {
    e.preventDefault();
    let left = parsePledge(split);
    const next = {};
    // Smallest needs first, so whatever they can't take passes on to the others.
    [...lendable].sort((a, b) => gapOf(a) - gapOf(b)).forEach((l, i, all) => {
      const amount = Math.min(gapOf(l), Math.floor(left / (all.length - i)));
      if (amount > 0) next[l.id] = String(amount / 100);
      left -= amount;
    });
    setPledges(next); setMessage('');
  }
  async function lend() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      await onLend(picked.map((p) => ({ loanId: p.loan.id, amount: p.amount })));
      setPledges({}); setSplit(''); sheet.current.close();
      setMessage(`${money(total)} lent across ${picked.length} ${picked.length === 1 ? 'loan' : 'loans'}. It waits in escrow until they draw it.`);
      window.scrollTo(0, 0);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); lock.current = false; }
  }

  return (
    <div className="lend">
      <h1>{loading && !loans.length ? 'Finding loans…' : `${open.length} ${open.length === 1 ? 'loan needs' : 'loans need'} funding`}</h1>
      <p className="sentence">Show loans repaid <select aria-label="Repaying" value={repay} onChange={(e) => setRepay(e.target.value)}>{Object.entries(REPAY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>, <select aria-label="Order" value={order} onChange={(e) => setOrder(e.target.value)}>{Object.entries(ORDER).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select> first.{onReload && <button type="button" className="text-link" disabled={loading} onClick={onReload}>Refresh</button>}</p>
      {loadError && <p className="error-box" role="alert">{loadError}</p>}
      <p className={message ? 'success-box' : 'quiet'} role="status">{message}</p>
      {lendable.length > 1 && (
        <form className="split-form" onSubmit={share}>
          <label htmlFor="split">Not sure who? Split</label>
          <span className="exact"><span>{market.symbol}</span><input id="split" inputMode="decimal" autoComplete="off" placeholder="0" value={split} onChange={(e) => setSplit(e.target.value.trim())} /></span>
          <button className="btn small" disabled={parsePledge(split) <= 0}>between all {lendable.length}</button>
        </form>
      )}
      {!loading && !loadError && !shown.length && <div className="empty"><h3>{open.length ? 'Nobody repays that way right now' : 'Nobody needs funding right now'}</h3>{open.length > 0 && <button className="btn small" onClick={() => setRepay('all')}>Show everyone</button>}</div>}
      <div className="needs">{shown.map((l) => <Need key={l.id} loan={l} title={detail} canLend={canLend(l)} value={pledges[l.id] ?? ''} onChange={(raw) => set(l.id, raw)} />)}</div>
      {!user && signIn}
      {user && user.role !== 'lender' && <p className="muted">You need a lender account to lend.</p>}

      {picked.length > 0 && (
        <div className="tray"><p><b>{money(total)}</b> across {picked.length} {picked.length === 1 ? 'loan' : 'loans'}</p><button type="button" className="text-link" onClick={() => setPledges({})}>Clear</button><button type="button" className="btn held" disabled={!valid} onClick={() => { setError(''); sheet.current.showModal(); }}>Review</button></div>
      )}
      <dialog ref={sheet} aria-labelledby="review-title" onCancel={(e) => busy && e.preventDefault()} onClick={(e) => { if (e.target === sheet.current && !busy) sheet.current.close(); }}>
        <div className="review">
          <h2 id="review-title">You're lending {money(total)}</h2>
          <ul>{picked.map((p) => <li key={p.loan.id}><span>{p.loan.borrower_name}<small>{p.loan.title}</small></span><b>{money(p.amount)}</b></li>)}</ul>
          <p>If everyone repays on time, that comes to about <b>{money(picked.reduce((s, p) => s + estimateRepayment(p.amount, p.loan), 0))}</b> with interest. This demo doesn't collect interest yet, so only the amount lent comes back.</p>
          {error && <p className="error-box" role="alert">{error}</p>}
          {short > 0 ? <><p className="error-box">You have {money(user.walletBalance)} free. You need {money(short)} more.</p>{addMoney}</>
            : <button type="button" className="btn wide" disabled={busy || !valid} onClick={lend}>{busy ? 'Lending…' : `Lend ${money(total)}`}</button>}
          <button type="button" className="text-link" disabled={busy} onClick={() => sheet.current.close()}>Keep choosing</button>
        </div>
      </dialog>
    </div>
  );
}
