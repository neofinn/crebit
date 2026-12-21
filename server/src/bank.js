import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {Configuration,PlaidApi,PlaidEnvironments} from 'plaid/legacy';

export function sandboxClient() {
  if(process.env.PLAID_ENV!=='sandbox'||!process.env.PLAID_CLIENT_ID||!process.env.PLAID_SECRET) return null;
  return new PlaidApi(new Configuration({basePath:PlaidEnvironments.sandbox,baseOptions:{timeout:15000,headers:{'PLAID-CLIENT-ID':process.env.PLAID_CLIENT_ID,'PLAID-SECRET':process.env.PLAID_SECRET}}}));
}
// Sandbox only. Key is outside SQLite; for production use a managed secret store.
function vault(dir) {
  const f=path.join(dir,'sandbox-vault.key'); fs.mkdirSync(dir,{recursive:true,mode:0o700});
  try { fs.writeFileSync(f,randomBytes(32),{flag:'wx',mode:0o600}); } catch(e){if(e.code!=='EEXIST')throw e;}
  const key=fs.readFileSync(f);
  return {seal(text){const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',key,iv), b=Buffer.concat([c.update(text,'utf8'),c.final()]); return Buffer.concat([iv,c.getAuthTag(),b]);},open(blob){const c=createDecipheriv('aes-256-gcm',key,blob.subarray(0,12)); c.setAuthTag(blob.subarray(12,28));return Buffer.concat([c.update(blob.subarray(28)),c.final()]).toString('utf8');}};
}
export function bankRouter(db,client,dir){
 const router=express.Router(), box=client?vault(dir):null, busy=new Set();
 db.exec('CREATE TABLE IF NOT EXISTS sandbox_items(user_id INTEGER PRIMARY KEY REFERENCES users(id), item_id TEXT UNIQUE NOT NULL, sealed BLOB NOT NULL)');
 const item=id=>db.prepare('SELECT * FROM sandbox_items WHERE user_id=?').get(id);
 const route=fn=>async(req,res)=>{
   res.set('Cache-Control','no-store');const id=req.user.id;
   if(busy.has(id))return res.status(409).json({error:'Another bank request is in progress. Try again.'});
   busy.add(id); try{await fn(req,res,id);}catch(e){
     const code=e.response?.data?.error_code;
     if(code==='ITEM_LOGIN_REQUIRED')return res.status(409).json({error:'Reconnect your test bank to continue.',reconnect:true});
     res.status(502).json({error:!client?'Sandbox credentials are not configured on the server.':'Sandbox request did not complete. Try again.'});
   }finally{busy.delete(id);}
 };
 router.get('/status',route(async(q,r,id)=>r.json({configured:!!client,linked:!!item(id)})));
 router.use((q,r,next)=>client?next():r.status(503).json({error:'Configure Plaid Sandbox credentials on the server, then restart.'}));
 router.post('/link',route(async(q,r,id)=>{
   const old=item(id);const args={client_name:'Crebit demo',language:'en',country_codes:['US'],user:{client_user_id:String(id)},...(old?{access_token:box.open(old.sealed)}:{products:['auth']})};
   const {data}=await client.linkTokenCreate(args);r.json({linkToken:data.link_token,update:!!old});
 }));
 router.post('/exchange',route(async(q,r,id)=>{
   if(item(id))return r.status(409).json({error:'A test bank is already linked.'});
   const t=q.body?.publicToken;if(typeof t!=='string'||!t.startsWith('public-sandbox-')||t.length>512)return r.status(400).json({error:'Expected a Sandbox Link result. Start Link again.'});
   const {data}=await client.itemPublicTokenExchange({public_token:t});
   db.prepare('INSERT INTO sandbox_items VALUES (?,?,?)').run(id,data.item_id,box.seal(data.access_token));r.json({linked:true});
 }));
 router.get('/accounts',route(async(q,r,id)=>{
   const i=item(id);if(!i)return r.status(404).json({error:'Link a test bank first.'});
   const {data}=await client.accountsGet({access_token:box.open(i.sealed)});
   r.json({accounts:data.accounts.map(a=>({name:a.name||'Test account',mask:a.mask||null,type:a.subtype||a.type}))});
 }));
 router.delete('/item',route(async(q,r,id)=>{
   const i=item(id);if(i){await client.itemRemove({access_token:box.open(i.sealed)});db.prepare('DELETE FROM sandbox_items WHERE user_id=?').run(id);} r.json({linked:false});
 }));return router;
}
