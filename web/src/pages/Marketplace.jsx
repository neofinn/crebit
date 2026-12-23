import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Board } from '../board/Board.jsx';

export function Marketplace() {
  const { user, loading: signingIn, refresh } = useAuth();
  const { state, key } = useLocation();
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
  return <Board key={key} loans={loans} user={user} onLend={lend} onReload={reload} loading={loading} loadError={error} preset={state ?? undefined}
    detail={(l) => <Link to={`/loans/${l.id}`}>{l.title}</Link>}
    addMoney={<Link className="btn primary wide" to="/wallet">Add money</Link>}
    signIn={<Link className="btn primary wide" to="/login">Sign in to lend</Link>} />;
}
