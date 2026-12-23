import {WalletTools} from '../WalletTools.jsx';
import { useEffect, useState } from 'react';
import { api, moneyIn, toMinor } from '../api.js';
import { marketFor } from '../markets.js';
import { useAuth } from '../auth.jsx';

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
      <div className="heading-row">
        <div><h1>Wallet</h1><p>Lenders deposit here to fund loans. Held money leaves your wallet until the borrower draws it or the request is cancelled.</p></div>
      </div>
      <div className="split">
        <div className="sheet">
          <div className="sheet-head">
            <div className="figure"><div className="k">Available balance</div><div className="v">{money(user?.walletBalance || 0)}</div></div>
          </div>
          <div className="sheet-body">
            {err && <div className="error-box">{err}</div>}
            {msg && <div className="success-box">{msg}</div>}
            <form className="form" onSubmit={(e) => { e.preventDefault(); op('deposit'); }}>
              <div className="row" style={{ alignItems: 'end' }}>
                <div className="field"><label>Amount ({market.symbol})</label><input type="number" min="1" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="e.g. 50000" /></div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn primary" disabled={busy || !amt} type="submit">Deposit</button>
                  <button className="btn ghost" disabled={busy || !amt} type="button" onClick={() => op('withdraw')}>Withdraw</button>
                </div>
              </div>
              <span className="hint muted" style={{ fontSize: 12 }}>Demo wallet — deposits are simulated instantly.</span>
            </form>
          </div>
        </div>
        <div className="panel">
          <h3>How money moves</h3>
          <p className="muted" style={{ fontSize: 14, lineHeight: 1.6 }}>
            When you fund a loan, Crebit acts as the bank and holds the amount in escrow. It isn't paid to the borrower yet. The borrower decides when to draw — in full, or in pieces as more lenders fund. Anything drawn is owed back to the lenders who released it, in proportion to their share.
          </p>
        </div>
      </div>
      {escrow && (
        <section className="panel stack">
          <h3>Crebit Bank escrow · {market.name}</h3>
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
      <WalletTools />
      <div className="sheet">
        <div className="sheet-body">
          <div>
            <div className="section-title">Transactions</div>
            {ledger.length === 0 ? <p className="muted">No transactions yet.</p> : (
              <table>
                <thead><tr><th>Date</th><th>What</th><th>Note</th><th className="r">Amount</th><th className="r">Balance</th></tr></thead>
                <tbody>
                  {ledger.map((l) => (
                    <tr key={l.id}>
                      <td className="muted">{l.created_at}</td>
                      <td>{TYPE_LABEL[l.type] || l.type}</td>
                      <td className="muted">{l.note}</td>
                      <td className="r num" style={{ color: l.amount < 0 ? 'var(--stamp)' : l.type === 'principal_outstanding' ? 'var(--muted)' : 'var(--mint)' }}>
                        {l.amount < 0 ? '−' : l.type === 'principal_outstanding' ? '' : '+'}{money(Math.abs(l.amount))}
                      </td>
                      <td className="r num">{l.balance_after != null ? money(l.balance_after) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
