import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { MARKETS } from '../markets.js';

function Poster() {
  return (
    <aside className="auth-poster">
      <div className="ledger-rule" />
      <div className="big">Cre<em>bit</em></div>
      <div>
        <p style={{ color: 'var(--gold)', fontFamily: 'var(--font-display)', fontSize: 20, marginBottom: 10 }}>
          Post what you need. Lenders fund it. The exchange holds it until you take it.
        </p>
        <p>Borrowers set the amount, term, rate and repayment terms. Anyone can lend any amount. Your money stays in escrow until the borrower chooses to draw it.</p>
      </div>
    </aside>
  );
}

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await login(email, password); nav('/'); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="auth">
      <Poster />
      <form className="auth-form form" onSubmit={submit}>
        <div>
          <h2>Sign in</h2>
          <p className="sub">Welcome back to the exchange.</p>
        </div>
        {err && <div className="error-box">{err}</div>}
        <div className="field"><label>Email</label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></div>
        <div className="field"><label>Password</label><input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></div>
        <button className="btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="muted" style={{ fontSize: 14 }}>New here? <Link to="/register">Create an account</Link></p>
      </form>
    </div>
  );
}

export function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [role, setRole] = useState('borrower');
  const [country, setCountry] = useState('IN');
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await register({ ...f, role, country }); nav(role === 'borrower' ? '/profile' : '/'); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="auth">
      <Poster />
      <form className="auth-form form" onSubmit={submit}>
        <div>
          <h2>Create account</h2>
          <p className="sub">Borrowers post requests. Lenders fund them. You can switch later by making a second account.</p>
        </div>
        {err && <div className="error-box">{err}</div>}
        <div className="field">
          <label>I want to</label>
          <div className="role-toggle" role="radiogroup">
            <button type="button" className={role === 'borrower' ? 'on' : ''} onClick={() => setRole('borrower')}>Borrow money</button>
            <button type="button" className={role === 'lender' ? 'on' : ''} onClick={() => setRole('lender')}>Lend money</button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="country">Country</label>
          <select id="country" value={country} onChange={(e) => setCountry(e.target.value)}>
            {Object.entries(MARKETS).map(([code, m]) => <option key={code} value={code}>{m.name} ({m.symbol})</option>)}
          </select>
          <span className="hint">Sets your currency. It can't be changed later.</span>
        </div>
        <div className="field"><label>Full name</label><input required value={f.name} onChange={set('name')} autoComplete="name" /></div>
        <div className="row">
          <div className="field"><label>Email</label><input type="email" required value={f.email} onChange={set('email')} autoComplete="email" /></div>
          <div className="field"><label>Phone</label><input value={f.phone} onChange={set('phone')} autoComplete="tel" /></div>
        </div>
        <div className="field"><label>Password</label><input type="password" required minLength={8} value={f.password} onChange={set('password')} autoComplete="new-password" /><span className="hint">At least 8 characters.</span></div>
        <button className="btn primary" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        <p className="muted" style={{ fontSize: 14 }}>Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </div>
  );
}
