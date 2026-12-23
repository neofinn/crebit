import {useCallback,useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../api.js';
import {useAuth} from '../auth.jsx';
import {Board} from '../board/Board.jsx';

export function Marketplace(){
  const {user,refresh}=useAuth(), [loans,setLoans]=useState([]),[loading,L]=useState(true),[error,E]=useState('');
  const generation=useRef(0), currency=user?.currency;
  const reload=useCallback(async()=>{
    const seq=++generation.current; L(true); E('');
    try{const rows=await api('GET',`/api/loans?status=open${currency?`&currency=${currency}`:''}`);if(seq===generation.current)setLoans(rows);}
    catch(e){if(seq===generation.current)E(e.message);}
    finally{if(seq===generation.current)L(false);}
  },[currency]);
  useEffect(()=>{reload();return ()=>{generation.current++;};},[reload,user?.id]);
  async function fund(id,amount){
    try{const loan=await api('POST',`/api/loans/${id}/fund`,{amount});setLoans(rows=>rows.map(l=>l.id===id?loan:l));}
    finally{await Promise.all([reload(),refresh()]);}
  }
  return <Board loans={loans} user={user} onFund={fund} onReload={reload} loading={loading} loadError={error} detail={l=><Link to={`/loans/${l.id}`}>{l.title}</Link>}/>;
}
