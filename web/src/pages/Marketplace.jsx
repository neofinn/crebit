import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtINR, fmtRate, freqLabel } from '../api.js';
import { useAuth } from '../auth.jsx';
import { EscrowBar, StatusTag } from '../components.jsx';

export function Marketplace() {
  const { user } = useAuth();
  const [loans, setLoans] = useState([]);
  const [filter, setFilter] = useState('open');
  const [err, setErr] = useState('');
  useEffect(() => {
    api('GET', `/api/loans${filter === 'all' ? '' : `?status=${filter}`}`).then(setLoans).catch((e) => setErr(e.message));
  }, [filter, user?.walletBalance]);
  return (
    <>
      <div className="heading-row">
        <div>
          <h1>Loan marketplace</h1>
          <p>Borrowers post the amount, term, rate and repayment terms they're offering. Fund any part of a request — your money stays in escrow until the borrower draws it.</p>
        </div>
        {user?.role === 'borrower' && <Link className="btn primary" to="/post">Post a request</Link>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {['open', 'funded', 'disbursed', 'closed', 'all'].map((s) => (
          <button key={s} className={`btn small ${filter === s ? '' : 'ghost'}`} onClick={() => setFilter(s)}>{s}</button>
        ))}
      </div>
      {err && <div className="error-box">{err}</div>}
      {loans.length === 0 ? (
        <div className="empty">
          <h3>Nothing here yet</h3>
          {user?.role === 'borrower' ? <p>Post the first loan request and let lenders come to you.</p> : <p>No loan requests match this filter right now.</p>}
          {user?.role === 'borrower' && <Link className="btn primary" to="/post">Post a request</Link>}
        </div>
      ) : (
        <div className="deal-list">
          {loans.map((l) => (
            <Link className="deal" key={l.id} to={`/loans/${l.id}`}>
              <div>
                <div className="title">{l.title}</div>
                <div className="meta">{l.borrower_name} · {l.city}{l.cibil_score ? ` · CIBIL ${l.cibil_score}` : ' · no CIBIL on file'}</div>
              </div>
              <div className="stat">
                <div className="k">Requested</div>
                <div className="v num">{fmtINR(l.amount_requested)}</div>
                <div className="meta">{fmtRate(l.annual_rate_bps)} · {l.term_months} mo · {l.payment_frequency}</div>
              </div>
              <div className="stat">
                <div className="k">Funded {Math.round((l.amount_funded / l.amount_requested) * 100)}%</div>
                <div className="v num">{fmtINR(l.amount_funded)}</div>
                {l.amount_disbursed > 0 && <div className="meta">{fmtINR(l.amount_disbursed)} drawn</div>}
              </div>
              <div>
                <EscrowBar loan={l} />
                <div style={{ marginTop: 8 }}><StatusTag status={l.status} /></div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
