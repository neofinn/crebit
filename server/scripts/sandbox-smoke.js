// Uses the official bypass for automated Sandbox testing. Never prints provider bodies.
import {sandboxClient} from '../src/bank.js';
const c=sandboxClient();
if(!c){console.error('Not run: configure server-side Sandbox credentials first.');process.exitCode=2;}else{
 let access;
 try{const {data:p}=await c.sandboxPublicTokenCreate({institution_id:'ins_109508',initial_products:['auth']});
 const {data:e}=await c.itemPublicTokenExchange({public_token:p.public_token});access=e.access_token;
 const {data:a}=await c.accountsGet({access_token:access});if(!a.accounts.length)throw Error();console.log('Sandbox API exchange and account retrieval passed.');}
 catch{console.error('Sandbox API smoke failed; check Sandbox configuration.');process.exitCode=1;}
 finally{if(access)try{await c.itemRemove({access_token:access});}catch{console.error('Sandbox Item cleanup failed; inspect the Sandbox Dashboard.');process.exitCode=1;}}
}
