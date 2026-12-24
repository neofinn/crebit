import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import './styles.css';
import { AuthProvider, useAuth } from './auth.jsx';
import { Layout } from './components.jsx';
import { Login, Register } from './pages/Auth.jsx';
import { Market } from './pages/Market.jsx';
import { Lend } from './pages/Lend.jsx';
import { Home } from './pages/Home.jsx';
import { Borrow } from './pages/Borrow.jsx';
import { Me, Bank } from './pages/Me.jsx';
import { LoanDetail } from './pages/LoanDetail.jsx';
import { Profile } from './pages/Profile.jsx';
import { Wallet } from './pages/Wallet.jsx';

function RequireAuth({ children, role }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <p className="muted" style={{ padding: 40 }}>Loading…</p>;
  if (!user) return <Navigate to="/login" state={{ from: loc }} replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return children;
}

function Start() {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted">Loading…</p>;
  return user ? <Home key={user.id} /> : <Lend />;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Start />} />
        <Route path="/market" element={<RequireAuth><Market /></RequireAuth>} />
        <Route path="/lend" element={<Lend />} />
        <Route path="/loans/:id" element={<LoanDetail />} />
        <Route path="/profile" element={<RequireAuth role="borrower"><Profile /></RequireAuth>} />
        <Route path="/borrow" element={<RequireAuth role="borrower"><Borrow /></RequireAuth>} />
        <Route path="/me" element={<RequireAuth><Me /></RequireAuth>} />
        <Route path="/bank" element={<RequireAuth><Bank /></RequireAuth>} />
        {/* Addresses from the previous design */}
        {[['/loans', '/lend'], ['/post', '/borrow'], ['/portfolio', '/'], ['/account', '/me'], ['/calculator', '/']].map(([from, to]) => <Route key={from} path={from} element={<Navigate to={to} replace />} />)}
        <Route path="/wallet" element={<RequireAuth><Wallet /></RequireAuth>} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider><App /></AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
