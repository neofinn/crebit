import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtRate, freqLabel, moneyIn } from '../api.js';
import { marketFor } from '../markets.js';
import { estimateRepayment } from '../returns.js';
import { Icon } from '../icons.jsx';
import { remainingTerm } from './terms.js';
import './board.css';

const gapOf = (l) => l.amount_requested - l.amount_funded;
const SORTS = {
  newest: ['Newest first', (a, b) => b.id - a.id],
  rate: ['Highest interest', (a, b) => b.annual_rate_bps - a.annual_rate_bps],
  term: ['Shortest term', (a, b) => a.term_months - b.term_months],
  filling: ['Closest to full', (a, b) => b.amount_funded / b.amount_requested - a.amount_funded / a.amount_requested],
};
const FREQUENCIES = { all: 'All', ...freqLabel };
const TERMS = { all: 'Any', m6: 'Up to 6 mo', m12: 'Up to 12 mo', m24: 'Up to 24 mo' };
export const NO_FILTER = { sort: 'newest', frequency: 'all', term: 'all' };

const Choices = ({ legend, options, value, onChange }) => (
  <fieldset className="choices"><legend>{legend}</legend>
    {Object.entries(options).map(([key, label]) => <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{Array.isArray(label) ? label[0] : label}</button>)}
  </fieldset>
);

function LoanCard({ loan, selected, canLend, disabled, onToggle, detail }) {
  const money = moneyIn(loan.currency);
  return (
    <article className={`loan-card ${selected ? 'selected' : ''}`}>
      <div className="loan-card-head">
        <div><h2>{detail(loan)}</h2><p>{loan.borrower_name}{loan.city && ` · ${loan.city}`}</p></div>
        {loan.cibil_score != null && <span className="score">{marketFor(loan.currency).score} <b>{loan.cibil_score}</b></span>}
      </div>
      <dl className="loan-facts">
        <div><dt>Loan amount</dt><dd>{money(loan.amount_requested)}</dd></div>
        <div><dt>Interest</dt><dd className="good">{fmtRate(loan.annual_rate_bps)}</dd></div>
        <div><dt>Term left</dt><dd>{remainingTerm(loan)}</dd></div>
        <div><dt>Repayment</dt><dd>{freqLabel[loan.payment_frequency]}</dd></div>
      </dl>
      <div className="loan-card-foot">
        <div>
          <div className="meter" role="img" aria-label={`${Math.round((loan.amount_funded / loan.amount_requested) * 100)}% funded`}><i style={{ width: `${(100 * loan.amount_funded) / loan.amount_requested}%` }} /></div>
          <small>Available to fund: <b>{money(gapOf(loan))}</b></small>
        </div>
        {canLend && <button type="button" className={`btn ${selected ? 'remove' : 'outline'}`} disabled={disabled} aria-pressed={selected} aria-label={`${selected ? 'Remove' : 'Add'} ${loan.title}`} onClick={onToggle}><Icon name={selected ? 'minus' : 'plus'} size={16} />{selected ? 'Remove' : 'Add'}</button>}
      </div>
    </article>
  );
}

function Confirm({ loans, currency, balance, budget, onBack, onLend, addMoney }) {
  const market = marketFor(currency), money = moneyIn(currency);
  const most = Math.max(...loans.map(gapOf));
  const least = Math.min(market.minLend, most);
  const start = budget ? Math.floor(budget / loans.length) : Math.min(market.suggested, Math.floor(balance / loans.length));
  const [raw, setRaw] = useState(String(Math.min(most, Math.max(budget ? 1 : least, start)) / 100));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false);
  const perLoan = Math.round(Number(raw) * 100);
  const valid = /^\d+(\.\d{1,2})?$/.test(raw) && Number.isSafeInteger(perLoan) && perLoan > 0 && perLoan <= most;
  const items = valid ? loans.map((l) => ({ loan: l, amount: Math.min(perLoan, gapOf(l)) })) : [];
  const total = items.reduce((s, i) => s + i.amount, 0);
  const back = items.reduce((s, i) => s + estimateRepayment(i.amount, i.loan), 0);
  const short = total - balance;
  async function submit(e) {
    e.preventDefault();
    if (lock.current || !valid || short > 0) return;
    lock.current = true; setBusy(true); setError('');
    try { await onLend(items.map((i) => ({ loanId: i.loan.id, amount: i.amount }))); }
    catch (e) { setError(e.message); setBusy(false); lock.current = false; }
  }
  return (
    <form className="confirm" onSubmit={submit}>
      <div className="page-title"><button type="button" className="icon-btn" aria-label="Back to loans" onClick={onBack} disabled={busy}><Icon name="back" /></button><h1>Confirm loan</h1></div>
      <section className="card">
        <label htmlFor="per-loan">I want to lend up to</label>
        <div className="big-input"><span>{market.symbol}</span><input id="per-loan" inputMode="decimal" autoComplete="off" value={raw} disabled={busy} onChange={(e) => setRaw(e.target.value)} style={{ width: `${Math.max(2, raw.length + 0.5)}ch` }} /><em>per loan</em></div>
        <input type="range" aria-label="Amount per loan" min={least} max={most} step={least === most ? 1 : 100} value={valid ? perLoan : least} disabled={busy} onChange={(e) => setRaw(String(Number(e.target.value) / 100))} />
        <div className="range-ends"><span>{money(least)}</span><span>{money(most)}</span></div>
        <div className="chips">{market.quickLend.filter((v) => v <= most).map((v) => <button type="button" key={v} disabled={busy} onClick={() => setRaw(String(v / 100))}>{money(v)}</button>)}</div>
        {!valid && <p className="field-error" role="alert">Enter an amount up to {money(most)}.</p>}
      </section>
      <p className="muted small">If a loan needs less than this, only the amount it still needs is lent.</p>
      <section className="card">
        <h2>Lending summary</h2>
        <dl className="summary">
          <div><dt>Total lending amount</dt><dd>{money(total)}</dd></div>
          <div><dt>Estimated repayment</dt><dd>{money(back)}</dd></div>
          <div><dt>Loans selected</dt><dd>{loans.length}</dd></div>
          <div><dt>Wallet balance</dt><dd>{money(balance)}</dd></div>
        </dl>
        <p className="muted small">The estimate includes interest at each loan's rate over its full term. This demo doesn't collect interest yet, so only the amount lent is paid back.</p>
        <details><summary>View selected loans</summary><ul className="plain">{items.map((i) => <li key={i.loan.id}><span>{i.loan.title}</span><b>{money(i.amount)}</b></li>)}</ul></details>
      </section>
      {error && <p className="error-box" role="alert">{error}</p>}
      <div className="action-bar">
        {valid && short > 0
          ? <div className="short"><p>You need {money(short)} more in your wallet.</p>{addMoney}</div>
          : <button className="btn primary wide" disabled={!valid || busy}>{busy ? 'Lending…' : `Lend ${money(total)}`}</button>}
      </div>
    </form>
  );
}

/**
 * Loan list, selection and confirm step. `preset` can carry { select: [ids] | 'all', confirm, budget, filter }.
 */
export function Board({ loans, user, onLend, detail, preset = {}, addMoney = null, signIn = null, preview = false, onReload, loading = false, loadError = '' }) {
  const [picked, setPicked] = useState(() => new Set(Array.isArray(preset.select) ? preset.select : []));
  const [filter, setFilter] = useState({ ...NO_FILTER, ...preset.filter });
  const [step, setStep] = useState(preset.confirm ? 'confirm' : 'list');
  const [message, setMessage] = useState('');
  const sheet = useRef(null), pickAll = useRef(preset.select === 'all');
  const lender = user?.role === 'lender';
  const available = loans.filter((l) => ['open', 'disbursed'].includes(l.status) && gapOf(l) > 0);
  const canLend = (l) => lender && l.currency === user.currency && l.borrower_id !== user.id;
  const shown = useMemo(() => available
    .filter((l) => (filter.frequency === 'all' || l.payment_frequency === filter.frequency) && (filter.term === 'all' || l.term_months <= Number(filter.term.slice(1))))
    .sort(SORTS[filter.sort][1]), [loans, filter]);
  const lendable = shown.filter(canLend);
  // Selections hidden by a filter, or filled by someone else, are never lent to.
  const chosen = lendable.filter((l) => picked.has(l.id)).slice(0, 100);
  const allChosen = lendable.length > 0 && chosen.length === lendable.length;
  useEffect(() => { if (pickAll.current && lendable.length) { pickAll.current = false; setPicked(new Set(lendable.map((l) => l.id))); } }, [lendable.length]);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);
  const toggle = (id) => setPicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const goal = Math.min(5, lendable.length);
  const filters = (filter.frequency !== 'all') + (filter.term !== 'all');

  async function lend(items) {
    const total = items.reduce((s, i) => s + i.amount, 0);
    await onLend(items);
    setPicked(new Set()); setStep('list');
    setMessage(`${moneyIn(user.currency)(total)} lent across ${items.length} ${items.length === 1 ? 'loan' : 'loans'}. It's held in escrow until the borrower draws it.`);
  }

  if (step === 'confirm' && chosen.length > 0) return <Confirm loans={chosen} currency={user.currency} balance={user.walletBalance} budget={preset.budget} onBack={() => setStep('list')} onLend={lend} addMoney={addMoney} />;

  return (
    <div className="loan-list">
      <div className="page-head">
        <div className="page-title"><h1>Live loans</h1><span className="live-pill"><i />{loading ? 'Loading' : `${available.length} live`}</span></div>
        {onReload && <button className="btn ghost small" disabled={loading} onClick={onReload}>Refresh</button>}
      </div>
      <div className="list-tools">
        {lendable.length > 0 ? <label className="check"><input type="checkbox" checked={allChosen} onChange={() => setPicked(allChosen ? new Set() : new Set(lendable.map((l) => l.id)))} />Select all</label> : <span className="muted small">{user && !lender ? 'You need a lender account to lend.' : 'Browse open requests'}</span>}
        <button type="button" className="btn link" onClick={() => sheet.current.showModal()}><Icon name="filter" size={15} />Filter & Sort{filters > 0 && ` (${filters})`}</button>
      </div>
      {loadError && <p className="error-box" role="alert">{loadError}</p>}
      <p className={message ? 'success-box' : ''} role="status">{message}</p>
      {!loading && !loadError && shown.length === 0 && <div className="empty"><h3>{available.length ? 'No loans match these filters' : 'No loans need funding right now'}</h3>{available.length ? <button className="btn outline" onClick={() => setFilter(NO_FILTER)}>Clear filters</button> : <p>New requests will show up here.</p>}</div>}
      <div className="loan-grid">
        {shown.map((l) => <LoanCard key={l.id} loan={l} detail={detail} canLend={canLend(l)} selected={canLend(l) && picked.has(l.id)} disabled={loading && !loans.length} onToggle={() => { setMessage(''); toggle(l.id); }} />)}
      </div>
      {preview && <p className="muted small">Interactive preview with simulated money.</p>}
      {lendable.length > 0 && (
        <div className="action-bar select-bar">
          <div className={`spread ${chosen.length >= goal ? 'done' : ''}`}><i style={{ width: `${Math.min(100, (chosen.length / goal) * 100)}%` }} /><span>{chosen.length === 0 ? 'Pick a few loans to spread your risk.' : chosen.length >= goal ? `Spread across ${chosen.length} ${chosen.length === 1 ? 'loan' : 'loans'}.` : `Add ${goal - chosen.length} more to spread your risk.`}</span></div>
          <button type="button" className="btn primary" disabled={!chosen.length || loading} onClick={() => setStep('confirm')}><span>Continue<small>{chosen.length} {chosen.length === 1 ? 'loan' : 'loans'}</small></span><Icon name="right" size={16} /></button>
        </div>
      )}
      {!user && signIn && <div className="action-bar">{signIn}</div>}
      <dialog className="sheet-dialog" ref={sheet} aria-label="Filter and sort" onClick={(e) => { if (e.target === sheet.current) sheet.current.close(); }}>
        <div className="sheet-inner">
          <h2>Filter & Sort</h2>
          <Choices legend="Sort by" options={SORTS} value={filter.sort} onChange={(sort) => setFilter({ ...filter, sort })} />
          <Choices legend="Repayment" options={FREQUENCIES} value={filter.frequency} onChange={(frequency) => setFilter({ ...filter, frequency })} />
          <Choices legend="Full term" options={TERMS} value={filter.term} onChange={(term) => setFilter({ ...filter, term })} />
          <div className="sheet-actions"><button type="button" className="btn ghost" onClick={() => setFilter(NO_FILTER)}>Reset</button><button type="button" className="btn primary" onClick={() => sheet.current.close()}>Show {shown.length} {shown.length === 1 ? 'loan' : 'loans'}</button></div>
        </div>
      </dialog>
    </div>
  );
}
