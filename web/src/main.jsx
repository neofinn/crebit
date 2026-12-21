import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import './styles.css';
import { AuthProvider, useAuth } from './auth.jsx';
import { Layout } from './components.jsx';
import { Login, Register } from './pages/Auth.jsx';
import { Marketplace } from './pages/Marketplace.jsx';
import { PostLoan } from './pages/PostLoan.jsx';
import { LoanDetail } from './pages/LoanDetail.jsx';
import { Profile } from './pages/Profile.jsx';
import { Wallet } from './pages/Wallet.jsx';
import { Portfolio } from './pages/Portfolio.jsx';

function RequireAuth({ children, role }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <p className="muted" style={{ padding: 40 }}>Loading…</p>;
  if (!user) return <Navigate to="/login" state={{ from: loc }} replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return children;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Marketplace />} />
        <Route path="/loans/:id" element={<LoanDetail />} />
        <Route path="/profile" element={<RequireAuth role="borrower"><Profile /></RequireAuth>} />
        <Route path="/post" element={<RequireAuth role="borrower"><PostLoan /></RequireAuth>} />
        <Route path="/portfolio" element={<RequireAuth><Portfolio /></RequireAuth>} />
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
