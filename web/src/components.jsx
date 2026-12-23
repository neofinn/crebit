import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { moneyIn, moneyParts } from './api.js';
import { Icon } from './icons.jsx';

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

/** Money with the decimals dimmed. */
export function Amount({ value, currency }) {
  const { whole, fraction } = moneyParts(currency, value);
  return <span className="num">{whole}<span className="fraction">{fraction}</span></span>;
}

export function PageHead({ title, sub, back }) {
  return (
    <div className="page-head">
      <div className="page-title">{back && <Link to={back} className="icon-btn" aria-label="Back"><Icon name="back" /></Link>}<h1>{title}</h1></div>
      {sub && <p className="muted">{sub}</p>}
    </div>
  );
}

const TABS = {
  lender: [['/', 'Dashboard', 'dashboard'], ['/loans', 'Live Loans', 'live'], ['/portfolio', 'Portfolio', 'portfolio'], ['/wallet', 'Wallet', 'wallet'], ['/account', 'Account', 'account']],
  borrower: [['/', 'Dashboard', 'dashboard'], ['/loans', 'Live Loans', 'live'], ['/post', 'Borrow', 'plus'], ['/portfolio', 'My Loans', 'portfolio'], ['/account', 'Account', 'account']],
};

export function Layout() {
  const { user } = useAuth();
  return (
    <div className={`shell ${user ? 'has-tabs' : ''}`}>
      <header className="topbar">
        <Link to="/" className="brand">Crebit<i /></Link>
        {user ? (
          <>
            <nav className="tabs" aria-label="Main">
              {TABS[user.role].map(([to, label, icon]) => <NavLink key={to} to={to} end={to === '/'}><Icon name={icon} size={22} /><span>{label}</span></NavLink>)}
            </nav>
            <Link to="/wallet" className="wallet-pill" aria-label="Wallet balance"><Icon name="wallet" size={16} /><b><Amount value={user.walletBalance} currency={user.currency} /></b></Link>
          </>
        ) : (
          <div className="topbar-right">
            <Link className="btn ghost small" to="/login">Sign in</Link>
            <Link className="btn primary small" to="/register">Create account</Link>
          </div>
        )}
      </header>
      <main className="page"><Outlet /></main>
      <footer className="footer-note">Crebit is a demo. Money is simulated; nothing real moves.</footer>
    </div>
  );
}
