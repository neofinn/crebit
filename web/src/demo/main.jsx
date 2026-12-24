import { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, setTransport } from '../api.js';
import { Ctx } from '../auth.jsx';
import { Layout, PageHead } from '../components.jsx';
import { Borrow } from '../pages/Borrow.jsx';
import { Home } from '../pages/Home.jsx';
import { Market } from '../pages/Market.jsx';
import { Lend } from '../pages/Lend.jsx';
import { Me } from '../pages/Me.jsx';
import { LoanDetail } from '../pages/LoanDetail.jsx';
import { Profile } from '../pages/Profile.jsx';
import { Wallet } from '../pages/Wallet.jsx';
import { createBank, seed, seedMarket } from './bank.js';
import '../styles.css';
import './demo.css';

function start(saved) {
  const bank = createBank(saved.bank);
  const people = saved.people ?? seed(bank);
  if (saved.bank && !saved.bank.trades?.length) seedMarket(bank);
  const at = { me: saved.me ?? people.meera, path: saved.path ?? '/' };
  setTransport(async (method, url, body) => bank.call(at.me, method, url, body));
  // Keep a viewer's place and changes when a new version of the page loads.
  window.claude?.hot?.snapshot?.(() => ({ bank: bank.snapshot(), people, ...at }));

  const OPTIONS = [[people.meera, 'Meera, a lender in India'], [people.asha, 'Asha, a borrower in India'], [people.grace, 'Grace, a lender in the US'], [people.sam, 'Sam, a borrower in the US']];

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
        <label className="demo-bar">View as <select aria-label="Use Crebit as" value={me} onChange={(e) => become(Number(e.target.value))}>{OPTIONS.map(([id, who]) => <option key={id} value={id}>{who}</option>)}</select></label>
        {account && account.user.id === me && (
          <Routes>
            <Route element={<Layout />} key={me}>
              <Route path="/" element={<Home key={me} />} />
              <Route path="/market" element={<Market />} />
              <Route path="/lend" element={<Lend />} />
              <Route path="/loans/:id" element={<LoanDetail />} />
              <Route path="/wallet" element={<Wallet />} />
              <Route path="/me" element={<Me />} />
              <Route path="/borrow" element={<Borrow />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/bank" element={<div className="narrow"><PageHead title="Test bank and ledger" back="/me" /><div className="empty"><h3>Only in the full app</h3><p>Linking a Plaid test bank and downloading a ledger checkpoint need the Crebit server.</p></div></div>} />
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
