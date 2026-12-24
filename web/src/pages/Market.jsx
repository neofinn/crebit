import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, moneyIn, toMinor } from '../api.js';
import { useAuth } from '../auth.jsx';
import { marketFor } from '../markets.js';
import './market.css';

const pct = (bps) => `${(bps / 100).toFixed(2)}%`;
const loansText = (n) => `${n} ${n === 1 ? 'loan' : 'loans'}`;

/** The last trades as a step line, oldest on the left. */
function RateLine({ trades }) {
  const rates = trades.map((t) => t.rate_bps).reverse();
  if (rates.length < 3) return null;
  const low = Math.min(...rates), span = Math.max(...rates) - low || 1, step = 300 / rates.length;
  const y = (r) => 54 - ((r - low) / span) * 44;
  const d = rates.map((r, i) => `${i ? 'V' : 'M0 '}${y(r)}H${(i + 1) * step}`).join('');
  return <svg className="rate-line" viewBox="0 0 300 64" preserveAspectRatio="none" role="img" aria-label={`Rate over the last ${rates.length} trades, from ${pct(rates[0])} to ${pct(rates.at(-1))}`}><path d={d} /></svg>;
}

function Side({ title, note, rows, kind, max, money, onPick, empty }) {
  return (
    <div className={`side ${kind}`}>
      <h3>{title}<small>{note}</small></h3>
      {rows.length === 0 ? <p className="muted">{empty}</p> : <ul>{rows.slice(0, 6).map((r) => (
        <li key={r.rate_bps}><button type="button" onClick={() => onPick(r.rate_bps)} aria-label={`Use ${pct(r.rate_bps)}, ${money(r.amount)} waiting${r.mine ? ', includes your order' : ''}`}>
          <i style={{ width: `${(100 * r.amount) / max}%` }} /><b>{pct(r.rate_bps)}</b><span>{money(r.amount)}{r.mine && <em>yours</em>}</span>
        </button></li>
      ))}</ul>}
    </div>
  );
}

function Order({ order, money, onCancel, busy }) {
  const done = order.amount - order.remaining, lend = order.side === 'lend';
  const state = order.status === 'filled' ? 'Done' : order.status === 'cancelled' ? 'Cancelled' : 'Waiting';
  return (
    <li className="order">
      <p><b>{lend ? 'Lend' : 'Borrow'} {money(order.amount)}</b> at {pct(order.rate_bps)} or {lend ? 'more' : 'less'}, {order.term_months} months{order.min_score && `, score ${order.min_score} or higher`}</p>
      <div className="order-bar" aria-hidden="true"><i style={{ width: `${(100 * done) / order.amount}%` }} /></div>
      <div className="order-foot"><small>{state}. {money(done)} of {money(order.amount)} {lend ? 'lent' : 'borrowed'}.</small>{order.status === 'open' && <button type="button" className="text-link" disabled={busy} aria-label={`Cancel order to ${lend ? 'lend' : 'borrow'} ${money(order.amount)} at ${pct(order.rate_bps)}`} onClick={() => onCancel(order)}>Cancel</button>}</div>
      {order.trades.length > 0 && <details><summary>{loansText(order.trades.length)} made</summary><ul className="rows">{order.trades.map((t) => <li key={t.loan_id}><Link className="line" to={`/loans/${t.loan_id}`}><span className="grow">{money(t.amount)}<small>at {pct(t.rate_bps)}</small></span></Link></li>)}</ul></details>}
    </li>
  );
}

export function Market() {
  const { user, profile, refresh } = useAuth();
  const lender = user.role === 'lender', money = moneyIn(user.currency), info = marketFor(user.currency);
  const [term, setTerm] = useState(12), [data, setData] = useState(null), [orders, setOrders] = useState([]);
  const [amount, setAmount] = useState(''), [rate, setRate] = useState(''), [score, setScore] = useState('');
  const [quote, setQuote] = useState(null), [quoteError, setQuoteError] = useState('');
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const current = useRef(term), lock = useRef(false);

  const load = useCallback(async () => {
    try {
      const [m, o] = await Promise.all([api('GET', `/api/market?term=${term}`), api('GET', '/api/orders')]);
      if (current.current === term) { setData(m); setOrders(o); }
    } catch (e) { setError(e.message); }
  }, [term]);
  useEffect(() => {
    current.current = term; load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 5000);
    return () => clearInterval(timer);
  }, [load, term]);
  // Someone else's order can trade with yours at any time, which changes your wallet.
  const filled = orders.reduce((s, o) => s + o.amount - o.remaining, 0);
  useEffect(() => { refresh(); }, [filled]);
  // Start from a sensible order; after that the numbers belong to the person typing.
  useEffect(() => {
    if (!data) return;
    setAmount((a) => a || String((data.lot * (lender ? 100 : 50)) / 100));
    setRate((r) => r || String((data.trades[0]?.rate_bps ?? 1200) / 100));
  }, [data, lender]);

  const input = { amount: toMinor(amount), rateBps: Math.round(Number(rate) * 100), termMonths: term, ...(lender && score ? { minScore: Number(score) } : {}) };
  const key = JSON.stringify(input), canOrder = lender || profile;
  useEffect(() => {
    if (!canOrder || !data) return undefined;
    let live = true;
    const timer = setTimeout(() => api('POST', '/api/orders/quote', JSON.parse(key)).then((q) => { if (live) { setQuote(q); setQuoteError(''); } }, (e) => { if (live) { setQuote(null); setQuoteError(e.message); } }), 150);
    return () => { live = false; clearTimeout(timer); };
  }, [key, data, canOrder]);

  async function run(fn) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setMessage('');
    try { setMessage(await fn()); }
    catch (e) { setError(e.message); }
    finally { await Promise.all([load(), refresh()]); setBusy(false); lock.current = false; }
  }
  const place = (e) => {
    e.preventDefault();
    run(async () => {
      const o = await api('POST', '/api/orders', input), done = o.amount - o.remaining, verb = lender ? 'lent' : 'borrowed';
      return [done > 0 && `${money(done)} ${verb} in ${loansText(o.trades.length)}. ${lender ? 'It waits in escrow until the borrower draws it.' : 'Draw it from My money.'}`, o.remaining > 0 && `${money(o.remaining)} is waiting in the market at ${pct(o.rate_bps)}.`].filter(Boolean).join(' ');
    });
  };
  const cancel = (o) => run(async () => { await api('POST', `/api/orders/${o.id}/cancel`); return `Order cancelled.${lender ? ` ${money(o.remaining)} is free again.` : ''}`; });

  if (!data) return error ? <p className="error-box" role="alert">{error}</p> : <p className="muted">Opening the market…</p>;
  const last = data.trades[0]?.rate_bps, before = data.trades[1]?.rate_bps, move = last && before ? last - before : 0;
  const max = Math.max(1, ...data.offers.map((r) => r.amount), ...data.bids.map((r) => r.amount));
  const short = lender ? input.amount - user.available : 0;
  const open = orders.filter((o) => o.status === 'open'), past = orders.filter((o) => o.status !== 'open');

  return (
    <div className="market">
      <section className="ticker">
        <div className="terms" role="group" aria-label="Loan length">{data.terms.map((t) => <button type="button" key={t.term} aria-pressed={term === t.term} onClick={() => { setTerm(t.term); setMessage(''); setRate(t.lastBps ? String(t.lastBps / 100) : rate); }}><span>{t.term} months</span><b>{t.lastBps ? pct(t.lastBps) : 'No trades'}</b></button>)}</div>
        <div className="last"><h1>{last ? `Money costs ${pct(last)} a year` : 'No trades yet'}</h1><p>{last ? `Last trade for a ${data.term}-month loan. ${move ? `${move > 0 ? 'Up' : 'Down'} ${pct(Math.abs(move))} from the trade before.` : 'Same as the trade before.'}` : 'Place the first order below.'}</p></div>
        <RateLine trades={data.trades} />
      </section>

      <div className="floor">
        {canOrder ? (
          <form className="ticket" onSubmit={place}>
            <h2>{lender ? 'Sell money: place a lend order' : 'Buy money: place a bid'}</h2>
            <p className="ask">
              {lender ? "I'll lend" : 'I want to borrow'} {info.symbol}<input aria-label="Order amount" className="mid" type="number" required min={data.lot / 100} step={data.lot / 100} value={amount} onChange={(e) => setAmount(e.target.value)} /> for {data.term} months at <input aria-label="Order rate, percent a year" className="rate" type="number" required min="0.25" max="60" step="0.25" value={rate} onChange={(e) => setRate(e.target.value)} />% or {lender ? 'more' : 'less'}{lender && <>, to borrowers scoring <select aria-label="Minimum score" value={score} onChange={(e) => setScore(e.target.value)}><option value="">anything</option>{[650, 700, 750, 800].map((n) => <option key={n} value={n}>{n} or higher</option>)}</select></>}.
            </p>
            <div className="outcome" aria-live="polite">
              {quoteError ? <span>{quoteError}</span> : quote && <>
                <b>{quote.now > 0 ? `${money(quote.now)} trades now at ${pct(quote.averageBps)}` : 'Waits for a match'}</b>
                <span>{quote.waiting > 0 ? `${quote.now > 0 ? `The other ${money(quote.waiting)} waits` : `${money(quote.waiting)} goes into the market`} at ${pct(input.rateBps)} until ${lender ? 'a borrower bids that much' : 'a lender accepts it'} or you cancel.` : lender ? "You get the borrowers' own bids, best first." : 'You get the cheapest offers first.'}</span>
              </>}
            </div>
            {error && <p className="error-box" role="alert">{error}</p>}
            {message && <p className="success-box" role="status">{message}</p>}
            {short > 0 ? <p>You have {money(user.available)} free. <Link to="/wallet">Add {money(short)}</Link></p> : <button className="btn wide" disabled={busy || !quote}>{busy ? 'Placing…' : lender ? 'Place lend order' : 'Place bid'}</button>}
            {lender && <small>Money on offer is set aside in your wallet until it's lent or you cancel.</small>}
          </form>
        ) : <section className="ticket"><h2>Set up your credit profile to bid</h2><p>Some lenders only accept borrowers above a certain {info.scoreText}.</p><Link className="btn" to="/profile">Set up your credit profile</Link></section>}

        <section className="book">
          <h2>Waiting orders</h2><p className="muted">Tap a rate to use it in your order.</p>
          <div className="sides">
            <Side kind="bids" title="Borrowers bid" note="Buying money" rows={data.bids} max={max} money={money} empty="No bids." onPick={(r) => setRate(String(r / 100))} />
            <Side kind="offers" title="Lenders offer" note="Selling money" rows={data.offers} max={max} money={money} empty="No offers." onPick={(r) => setRate(String(r / 100))} />
          </div>
          {lender && data.offers[0]?.rate_bps <= data.bids[0]?.rate_bps && <p className="muted">An offer below the best bid is waiting for a borrower with a higher score.</p>}
          {data.needsHigherScore > 0 && <p className="muted">{money(data.needsHigherScore)} more is offered only to higher scores than yours.</p>}
        </section>

        <section>
          <h2>Your orders</h2>
          {open.length ? <ul className="rows">{open.map((o) => <Order key={o.id} order={o} money={money} busy={busy} onCancel={cancel} />)}</ul> : <p className="muted">Nothing waiting. Orders you place appear here.</p>}
          {past.length > 0 && <details className="finished"><summary>{past.length} finished</summary><ul className="rows">{past.map((o) => <Order key={o.id} order={o} money={money} busy={busy} onCancel={cancel} />)}</ul></details>}
        </section>

        <section>
          <h2>Recent trades</h2>
          {data.trades.length ? <ol className="plan trades">{data.trades.slice(0, 8).map((t) => <li key={t.id}><b>{pct(t.rate_bps)}</b><span>{money(t.amount)}</span></li>)}</ol> : <p className="muted">None yet for this loan length.</p>}
        </section>
      </div>
      <p className="by-hand">{lender ? <>Rather choose the person yourself? <Link to="/lend">Browse loan requests</Link></> : <>Rather explain your reasons and set your own terms? <Link to="/borrow">Post a loan request</Link></>}</p>
    </div>
  );
}
