import {useState,useEffect} from 'react';
import {usePlaidLink} from 'react-plaid-link';
import {api} from './api.js';

function LinkButton({session,finish,back}){
 const [error,setError]=useState('');
 const link=usePlaidLink({token:session.linkToken,onSuccess:async t=>{try{if(!session.update)await api('POST','/api/bank/exchange',{publicToken:t}); await finish();}catch(e){setError(e.message);}},onExit:e=>e?setError('Link did not complete. Start again.'):back()});
 return <div><button className="btn primary" disabled={!link.ready} onClick={()=>link.open()}>{session.update?'Reconnect':'Open Plaid Link'}</button> <button className="btn ghost" onClick={back}>Back</button>{(error||link.error)&&<p role="alert">{error||'Could not load Link. Check your connection and retry.'}</p>}</div>;
}
export function WalletTools(){
 const [bank,B]=useState(null),[accounts,A]=useState([]),[session,S]=useState(null),[error,E]=useState(''),[busy,W]=useState(false),[audit,H]=useState(null),[auditError,X]=useState('');
 async function work(f){W(true);E('');try{await f();}catch(e){E(e.message);}finally{W(false);}}
 async function reload(){S(null);const b=await api('GET','/api/bank/status');B(b);A([]);if(b.linked&&b.configured)A((await api('GET','/api/bank/accounts')).accounts);}
 useEffect(()=>{work(reload);},[]);
 async function receipt(){H(null);X('');try{const c=await api('GET','/api/ledger/checkpoint');H(c);const url=URL.createObjectURL(new Blob([JSON.stringify(c,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`crebit-checkpoint-${c.height}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{X('Could not verify the ledger. No checkpoint was issued.');}}
 return <div className="split"><section className="panel stack"><h3>Test bank connection</h3><p>Link a fictional US bank through Plaid Sandbox. This does not add funds, check credit or move money. Plaid covers US test banks only.</p>{bank&&!bank.configured?<p className="muted">Sandbox keys are not configured. Follow the server setup in the README, then refresh.</p>:session?<LinkButton session={session} finish={()=>work(reload)} back={()=>S(null)}/>:bank&&<div><button className="btn" disabled={busy} onClick={()=>work(async()=>S(await api('POST','/api/bank/link')))}>{bank.linked?'Reconnect test bank':'Connect test bank'}</button> {bank.linked&&<button disabled={busy} className="btn ghost" onClick={()=>work(async()=>{await api('DELETE','/api/bank/item');await reload();})}>Disconnect</button>}</div>}
 {accounts.map((a,i)=><p key={i}>{a.name} {a.mask&&`••${a.mask}`} <small>{a.type}</small></p>)}{error&&<p role="alert">{error} <button className="btn link" onClick={()=>work(reload)}>Retry</button></p>}</section>
 <section className="panel stack"><h3>Ledger checkpoint</h3><p>Save a receipt for the exchange history up to this moment. Keep it outside Crebit to check that these entries haven’t changed.</p><button className="btn ghost" onClick={receipt}>Verify & download checkpoint</button>{audit&&<small role="status" style={{overflowWrap:'anywhere'}}>Verified {audit.height} entries. SHA-256: {audit.head}</small>}{auditError&&<p role="alert">{auditError}</p>}</section></div>;
}
