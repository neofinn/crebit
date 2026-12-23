import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Board } from './Board.jsx';
import { moneyIn } from '../api.js';
import '../styles.css';

const seed = [
  ['Shop expansion', 'Asha Rao', 'Pune', 500000, 300000, 1400, 24, 780, 'monthly'],
  ['Delivery van', 'Rohit Mehta', 'Mumbai', 300000, 125000, 1650, 18, 710, 'monthly'],
  ['Equipment upgrade', 'Anita Das', 'Kolkata', 100000, 90000, 1250, 12, 742, 'quarterly'],
].map(([title, borrower_name, city, ask, raised, annual_rate_bps, term_months, cibil_score, payment_frequency], i) => ({
  id: i + 1, title, borrower_name, city, annual_rate_bps, term_months, cibil_score, payment_frequency,
  amount_requested: ask * 100, amount_funded: raised * 100, status: 'open', currency: 'INR',
}));

function Demo() {
  const [loans, setLoans] = useState(seed), [balance, setBalance] = useState(25000000);
  function lend(items) {
    setLoans((rows) => rows.map((l) => ({ ...l, amount_funded: l.amount_funded + (items.find((i) => i.loanId === l.id)?.amount ?? 0) })));
    setBalance((n) => n - items.reduce((s, i) => s + i.amount, 0));
  }
  return (
    <div className="shell">
      <header className="topbar"><b className="brand">Crebit<i /></b><span className="wallet-pill">Demo wallet <b>{moneyIn('INR')(balance)}</b></span></header>
      <main className="page"><Board loans={loans} user={{ id: 10, role: 'lender', currency: 'INR', walletBalance: balance }} preview detail={(l) => l.title} onLend={lend} /></main>
      <footer className="footer-note">Fictional requests. Refresh to reset. No bank link or real transaction.</footer>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<Demo />);
