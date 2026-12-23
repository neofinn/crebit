import {useRef,useState} from 'react';
import {moneyIn,fmtRate} from '../api.js';
import {marketFor} from '../markets.js';
import {remainingTerm} from './terms.js';
import './board.css';

export function Board({loans,user,onFund,detail,preview=false,onReload,loading=false,loadError=''}) {
  const [drafts,setDrafts]=useState({}), [message,announce]=useState(''), [working,setWorking]=useState(false);
  const lock=useRef(false);
  const available=loans.filter(l=>['open','disbursed'].includes(l.status)&&l.amount_requested>l.amount_funded);
  async function execute(l,amount){
    if(lock.current)return;
    lock.current=true;setWorking(true);announce('');
    try{await onFund(l.id,amount);announce(`${moneyIn(l.currency)(amount)} committed to ${l.title}. Funds are held until the borrower draws.`);}
    catch(e){announce(e.message);}
    finally{setWorking(false);lock.current=false;}
  }
  return <div className="loanboard"><div className="board-heading"><div><h1>Exchange board</h1><p>Available loan requests. Pending is the amount still open to lenders.</p></div>{onReload&&<button className="btn ghost small" disabled={working||loading} onClick={onReload}>Refresh board</button>}</div>
  <div className="board-strip"><strong>{loading?'Loading…':`${available.length} available ${available.length===1?'request':'requests'}`}</strong><span>{preview?'Interactive preview · simulated rupees':`Demo exchange · ${user?.currency??'INR and USD'}`}</span></div>
  {loadError&&<p className="error-box" role="alert">{loadError}</p>}<p className="board-message" role="status">{message}</p>
  {!available.length&&!loading&&!loadError&&<div className="empty"><h3>No requests available for funding</h3><p>Fully funded and cancelled requests are not listed here.</p></div>}
  {available.map(l=>{
    const money=moneyIn(l.currency), market=marketFor(l.currency), sameMarket=marketFor(user?.currency)===market;
    const gap=l.amount_requested-l.amount_funded, balance=user?.walletBalance??0;
    const suggested=Math.min(market.suggested,gap,balance), raw=drafts[l.id]??(suggested>0?String(suggested/100):'');
    const amount=Math.round(Number(raw)*100), valid=/^\d+(\.\d{1,2})?$/.test(raw)&&Number.isSafeInteger(amount)&&amount>0&&amount<=gap&&amount<=balance;
    return <article className="request" key={l.id}><div className="request-head"><div><small>Request #{String(l.id).padStart(3,'0')}</small><h2>{detail(l)}</h2><p>{l.borrower_name} · {l.city}</p></div><span className="board-frequency">{l.payment_frequency} payments</span></div>
    <dl className="request-facts">{[['Requested amount',money(l.amount_requested)],['Pending amount',money(gap)],['Interest rate',fmtRate(l.annual_rate_bps)],['Remaining term',remainingTerm(l)]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="fund-meter" aria-label={`${Math.round(l.amount_funded/l.amount_requested*100)}% funded`}><i style={{width:`${100*l.amount_funded/l.amount_requested}%`}}/></div>
    <div className="board-action"><small>{l.disbursed_at?'Term runs from first draw.':'Term starts at first draw.'}</small>
    {user?.role==='lender'&&sameMarket&&user.id!==l.borrower_id?<form onSubmit={e=>{e.preventDefault();if(valid)execute(l,amount);}}><label>Contribution ({market.symbol})<input aria-label={`Contribution for ${l.title}`} type="number" min="0.01" max={Math.min(gap,balance)/100} step="0.01" value={raw} disabled={working} onChange={e=>setDrafts({...drafts,[l.id]:e.target.value})}/></label><button type="submit" className="btn" disabled={!valid||working||loading||!!loadError}>{valid?`Fund ${money(amount)}`:'Fund request'}</button>{!valid&&<small>{balance<=0?'Add demo funds to your wallet first.':`Enter ${market.symbol}0.01 to ${money(Math.min(gap,balance))}.`}</small>}</form>:user?<small>{market.name} lender account required to fund</small>:<a className="btn ghost small" href="/login">Sign in to fund</a>}</div></article>;
  })}</div>;
}
