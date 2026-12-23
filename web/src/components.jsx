import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { moneyIn } from './api.js';

export function EscrowBar({ loan }) {
  const money = moneyIn(loan.currency);
  const total = loan.amount_requested;
  const commitments = (loan.commitments ?? [{id:'total', amount:loan.amount_funded, amount_released:loan.amount_disbursed}]).filter((c) => c.status !== 'refunded');
  const released = commitments.reduce((s, c) => s + c.amount_released, 0);
  const held = commitments.reduce((s, c) => s + (c.amount - c.amount_released), 0);
  const pending = Math.max(0, total - released - held);
  return (
    <div>
      <div className="escrow-bar" role="img" aria-label={`${money(released)} released, ${money(held)} held, ${money(pending)} unfunded`}>
        {commitments.map((c) => (
          <span key={c.id} style={{ display: 'contents' }}>
            {c.amount_released > 0 && <div className="seg released" style={{ width: `${(c.amount_released / total) * 100}%` }} />}
            {c.amount - c.amount_released > 0 && <div className="seg held" style={{ width: `${((c.amount - c.amount_released) / total) * 100}%` }} />}
          </span>
        ))}
        {pending > 0 && <div className="seg pending" style={{ width: `${(pending / total) * 100}%` }} />}
      </div>
      <div className="escrow-legend">
        <span className="released"><i />Released to borrower {money(released)}</span>
        <span className="held"><i />Held in escrow {money(held)}</span>
        <span className="pending"><i />Still unfunded {money(pending)}</span>
      </div>
    </div>
  );
}

export function StatusTag({ status }) {
  return <span className={`tag ${status}`}>{status}</span>;
}

export function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="brand">Crebit<i /></Link>
        <nav className="nav">
          <NavLink to="/" end>Marketplace</NavLink>
          {user?.role === 'borrower' && <>
            <NavLink to="/profile">Credit profile</NavLink>
            <NavLink to="/post">Post a request</NavLink>
          </>}
          {user && <NavLink to="/portfolio">Portfolio</NavLink>}
          {user && <NavLink to="/wallet">Wallet</NavLink>}
        </nav>
        <div className="topbar-right">
          {user ? (
            <>
              <div className="wallet-pill"><span>Wallet</span><b className="num">{moneyIn(user.currency)(user.walletBalance)}</b></div>
              <span className="muted">{user.name}</span>
              <button className="btn ghost small" onClick={logout}>Sign out</button>
            </>
          ) : (
            <>
              <Link className="btn ghost small" to="/login">Sign in</Link>
              <Link className="btn primary small" to="/register">Create account</Link>
            </>
          )}
        </div>
      </header>
      <main className="page"><Outlet /></main>
      <footer className="footer-note">Crebit is a demo exchange. Funds are simulated; no real money moves.</footer>
    </div>
  );
}
