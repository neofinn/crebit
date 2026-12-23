import { Link, useNavigate } from 'react-router-dom';
import { moneyIn } from '../api.js';
import { useAuth } from '../auth.jsx';
import { marketFor } from '../markets.js';
import { PageHead } from '../components.jsx';
import { WalletTools } from '../WalletTools.jsx';

const Row = ({ to, title, sub }) => <li><Link className="line" to={to}><span className="grow">{title}<small>{sub}</small></span></Link></li>;

export function Me() {
  const { user, profile, logout } = useAuth();
  const nav = useNavigate(), market = marketFor(user.currency);
  return (
    <div className="narrow">
      <PageHead title={user.name} sub={`${user.role === 'lender' ? 'Lender' : 'Borrower'} in ${user.country === 'US' ? 'the ' : ''}${market.name}. ${user.email}`} />
      <ul className="rows">
        <Row to="/wallet" title="Wallet" sub={`${moneyIn(user.currency)(user.walletBalance)} free. Add, withdraw and see every movement.`} />
        {user.role === 'borrower' && <Row to="/profile" title="Credit profile" sub={profile ? `${market.score} ${profile.cibil_score}, self-reported` : 'Needed before you can borrow'} />}
        {user.role === 'borrower' && <Row to="/lend" title="Other people borrowing" sub="See what terms others are offering" />}
        <Row to="/bank" title="Test bank and ledger" sub="Link a fictional US bank, or check the records" />
      </ul>
      <button type="button" className="text-link leave" onClick={() => { logout(); nav('/login'); }}>Sign out</button>
    </div>
  );
}
export const Bank = () => <div><PageHead title="Test bank and ledger" back="/me" /><WalletTools /></div>;
