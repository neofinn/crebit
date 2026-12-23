import { useEffect, useState } from 'react';
import { api, moneyIn, toMinor } from '../api.js';
import { marketFor } from '../markets.js';
import { useAuth } from '../auth.jsx';
import { Amount, PageHead } from '../components.jsx';

const TYPE_LABEL = {
  deposit: 'Deposit', withdrawal: 'Withdrawal', escrow_hold: 'Held in escrow (lent)',
  escrow_refund: 'Escrow refund', principal_repaid: 'Principal repaid by borrower',
  settlement_payment: 'Principal repayment', principal_outstanding: 'Released to borrower (owed to you)',
};

export function Wallet() {
  const { user, refresh } = useAuth();
  const money = moneyIn(user?.currency);
  const market = marketFor(user?.currency);
  const [ledger, setLedger] = useState([]);
  const [escrow, setEscrow] = useState(null);
  const [amt, setAmt] = useState('');
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);

  async function load() { try { const [rows, bank] = await Promise.all([api('GET', '/api/wallet/ledger'), api('GET', '/api/escrow')]); setLedger(rows); setEscrow(bank); } catch (e) { setErr(e.message); } }
  useEffect(() => { load(); }, [user?.walletBalance]);

  async function op(kind) {
    setErr(''); setMsg(''); setBusy(true);
    try {
      await api('POST', `/api/wallet/${kind}`, { amount: toMinor(amt) });
      setMsg(kind === 'deposit' ? 'Money added to your wallet.' : 'Withdrawal recorded.');
      setAmt(''); await Promise.all([load(), refresh()]);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="stack">
      <PageHead title="Wallet" />
      <section className="card">
        <small className="muted">Available balance</small>
        <div className="headline"><Amount value={user?.walletBalance || 0} currency={user?.currency} /></div>
        {err && <div className="error-box" role="alert">{err}</div>}
        {msg && <div className="success-box" role="status">{msg}</div>}
        <form className="form" onSubmit={(e) => { e.preventDefault(); op('deposit'); }}>
          <div className="field"><label htmlFor="wallet-amount">Amount ({market.symbol})</label><input id="wallet-amount" type="number" min="0.01" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="Enter an amount" /></div>
          <div className="chips">{market.quickAdd.map((v) => <button type="button" key={v} onClick={() => setAmt(String((toMinor(amt || 0) + v) / 100))}>+ {money(v)}</button>)}</div>
          <div className="button-pair"><button className="btn primary" disabled={busy || !amt} type="submit">Add money</button><button className="btn outline" disabled={busy || !amt} type="button" onClick={() => op('withdraw')}>Withdraw</button></div>
          <span className="hint muted small">Demo wallet. Deposits and withdrawals are simulated.</span>
        </form>
      </section>
      {escrow && (
        <section className="card">
          <h2>Crebit Bank escrow · {market.name}</h2>
          <p className="muted">Simulated. Totals for every {escrow.currency} loan on Crebit, not only yours.</p>
          <div className="figures">
            <div className="figure"><div className="k">Held now</div><div className="v">{money(escrow.held)}</div></div>
            <div className="figure"><div className="k">Received from lenders</div><div className="v">{money(escrow.received)}</div></div>
            <div className="figure"><div className="k">Released to borrowers</div><div className="v">{money(escrow.released)}</div></div>
            <div className="figure"><div className="k">Refunded to lenders</div><div className="v">{money(escrow.refunded)}</div></div>
          </div>
          {escrow.reconciled ? <p className="muted">Escrow matches every lender commitment.</p> : <p className="error-box" role="alert">Escrow does not match lender commitments. Stop and check the ledger.</p>}
        </section>
      )}
      <section>
        <h2 className="block-title">Transactions</h2>
        {ledger.length === 0 ? <div className="empty"><p>No transactions yet.</p></div> : (
          <ul className="card list transactions">
            {ledger.map((l) => (
              <li className="list-row" key={l.id}>
                <span className="grow">{TYPE_LABEL[l.type] || l.type}<small>{l.note}</small><small>{l.created_at}</small></span>
                <span className="r"><b className={l.amount < 0 ? 'bad' : l.type === 'principal_outstanding' ? 'muted' : 'good'}>{l.amount < 0 ? '−' : l.type === 'principal_outstanding' ? '' : '+'}{money(Math.abs(l.amount))}</b>{l.balance_after != null && <small>Balance {money(l.balance_after)}</small>}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
