import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Board } from '../board/Board.jsx';

export function Lend() {
  const { user, loading: signingIn, refresh } = useAuth();
  const [loans, setLoans] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const generation = useRef(0), currency = user?.currency;
  const reload = useCallback(async () => {
    const seq = ++generation.current; setLoading(true); setError('');
    try { const rows = await api('GET', `/api/loans?status=open${currency ? `&currency=${currency}` : ''}`); if (seq === generation.current) setLoans(rows); }
    catch (e) { if (seq === generation.current) setError(e.message); }
    finally { if (seq === generation.current) setLoading(false); }
  }, [currency]);
  useEffect(() => { if (!signingIn) reload(); return () => { generation.current++; }; }, [reload, signingIn, user?.id]);
  async function lend(items) {
    try { await api('POST', '/api/loans/fund-many', { items }); }
    finally { await Promise.all([reload(), refresh()]); }
  }
  return <>{user && <Link className="go-back" to="/market">Market</Link>}<Board loans={loans} user={user} onLend={lend} onReload={reload} loading={loading} loadError={error}
    detail={(l) => <Link to={`/loans/${l.id}`}>{l.title}</Link>}
    addMoney={<Link className="btn wide" to="/wallet">Add money</Link>}
    signIn={<Link className="btn wide" to="/login">Sign in to lend</Link>} /></>;
}
