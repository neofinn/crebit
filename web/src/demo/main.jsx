import { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, setTransport } from '../api.js';
import { Ctx } from '../auth.jsx';
import { Layout, PageHead } from '../components.jsx';
import { Account, Calculator } from '../pages/Account.jsx';
import { Dashboard } from '../pages/Dashboard.jsx';
import { LoanDetail } from '../pages/LoanDetail.jsx';
import { Marketplace } from '../pages/Marketplace.jsx';
import { Portfolio } from '../pages/Portfolio.jsx';
import { PostLoan } from '../pages/PostLoan.jsx';
import { Profile } from '../pages/Profile.jsx';
import { Wallet } from '../pages/Wallet.jsx';
import { createBank, seed } from './bank.js';
import '../styles.css';
import './demo.css';

function start(saved) {
  const bank = createBank(saved.bank);
  const people = saved.people ?? seed(bank);
  const at = { me: saved.me ?? people.meera, path: saved.path ?? '/' };
  setTransport(async (method, url, body) => bank.call(at.me, method, url, body));
  // Keep a viewer's place and changes when a new version of the page loads.
  window.claude?.hot?.snapshot?.(() => ({ bank: bank.snapshot(), people, ...at }));

  const OPTIONS = [[people.meera, 'Lender', 'India'], [people.asha, 'Borrower', 'India'], [people.grace, 'Lender', 'US'], [people.sam, 'Borrower', 'US']];

  function Demo() {
    const [me, setMe] = useState(at.me), [account, setAccount] = useState(null);
    const nav = useNavigate(), { pathname } = useLocation();
    useEffect(() => { at.path = pathname; window.scrollTo(0, 0); }, [pathname]);
    const refresh = useCallback(async () => setAccount(await api('GET', '/api/me')), []);
    useEffect(() => { refresh(); }, [refresh]);
    function become(id) { at.me = id; setMe(id); refresh(); nav('/'); }
    const value = useMemo(() => ({ user: account?.user ?? null, profile: account?.profile ?? null, loading: !account, refresh, logout() {} }), [account, refresh]);
    return (
      <Ctx.Provider value={value}>
        <div className="demo-bar" role="group" aria-label="View Crebit as">
          <span>View as</span>
          {OPTIONS.map(([id, role, place]) => <button type="button" key={id} aria-pressed={me === id} onClick={() => become(id)}>{role}<small>{place}</small></button>)}
        </div>
        {account && account.user.id === me && (
          <Routes>
            <Route element={<Layout />} key={me}>
              <Route path="/" element={<Dashboard key={me} />} />
              <Route path="/loans" element={<Marketplace />} />
              <Route path="/loans/:id" element={<LoanDetail />} />
              <Route path="/portfolio" element={<Portfolio />} />
              <Route path="/wallet" element={<Wallet />} />
              <Route path="/account" element={<Account />} />
              <Route path="/calculator" element={<Calculator />} />
              <Route path="/post" element={<PostLoan />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/bank" element={<div className="stack narrow"><PageHead title="Bank & ledger" back="/account" /><div className="empty"><h3>Only in the full app</h3><p>Linking a Plaid test bank and downloading a ledger checkpoint need the Crebit server.</p></div></div>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        )}
      </Ctx.Provider>
    );
  }
  createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[at.path]}><Demo /></MemoryRouter>);
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready((data) => start(data ?? {})); else start(hot?.data ?? {});
