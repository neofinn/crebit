import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { moneyIn } from './api.js';

export const firstName = (name) => name.split(' ')[0];
export const STATUS = { open: 'Raising money', funded: 'Fully funded', disbursed: 'Money drawn', closed: 'Repaid', cancelled: 'Cancelled', defaulted: 'Defaulted' };

/**
 * Crebit's one recurring picture: a sum of money split by where it is.
 * parts: [{ key, label, value, note }], where key (free, held, out, open, back) sets the colour.
 */
export function Track({ parts, currency }) {
  const money = moneyIn(currency), shown = parts.filter((p) => p.value > 0);
  return (
    <div className="track">
      <div className="track-bar" aria-hidden="true">{shown.map((p) => <i key={p.key} className={p.key} style={{ flexGrow: p.value }} />)}</div>
      <dl>{parts.map((p) => <div key={p.key} className={p.key}><dt>{p.label}</dt><dd>{money(p.value)}</dd></div>)}</dl>
    </div>
  );
}

/** The same picture, stacked and tappable, for the home screen. */
export function MoneyMap({ parts, currency, selected, onSelect }) {
  const money = moneyIn(currency), total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div className="map" role="group" aria-label="Where the money is">
      {parts.map((p) => (
        <button type="button" key={p.key} className={p.key} aria-pressed={selected === p.key} style={{ flexGrow: total ? p.value / total : 1 }} onClick={() => onSelect(selected === p.key ? null : p.key)}>
          <span>{p.label}<small>{p.note}</small></span><b>{money(p.value)}</b>
        </button>
      ))}
    </div>
  );
}

export function EscrowBar({ loan }) {
  const live = loan.commitments.filter((c) => c.status !== 'refunded');
  const out = live.reduce((s, c) => s + c.amount_released, 0), held = live.reduce((s, c) => s + c.amount - c.amount_released, 0);
  return <Track currency={loan.currency} parts={[
    { key: 'out', label: 'Drawn', value: out }, { key: 'held', label: 'Waiting in escrow', value: held }, { key: 'open', label: 'Still needed', value: loan.amount_requested - out - held },
  ]} />;
}

export function PageHead({ title, sub, back, backLabel = 'Back' }) {
  return <div className="page-head">{back && <Link to={back} className="go-back">{backLabel}</Link>}<h1>{title}</h1>{sub && <p>{sub}</p>}</div>;
}

export function Layout() {
  const { user } = useAuth();
  const places = user?.role === 'borrower' ? [['/', 'My money'], ['/borrow', 'Borrow'], ['/me', 'Me']] : [['/', 'My money'], ['/lend', 'Lend'], ['/me', 'Me']];
  return (
    <div className={`shell ${user ? 'signed-in' : ''}`}>
      <header className="topbar">
        <Link to="/" className="brand">crebit</Link>
        {user ? <nav className="places" aria-label="Main">{places.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}</nav>
          : <div className="topbar-right"><Link className="text-link" to="/login">Sign in</Link><Link className="btn small" to="/register">Create account</Link></div>}
      </header>
      <main className="page"><Outlet /></main>
      <footer className="footer-note">Crebit is a demo. Money is simulated; nothing real moves.</footer>
    </div>
  );
}
