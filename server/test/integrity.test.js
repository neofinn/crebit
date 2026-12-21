import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verify,installAudit} from '../src/audit.js';
process.env.CREBIT_DB=':memory:';
const {db,moveMoney,tx}=await import('../src/db.js');
db.prepare("INSERT INTO users(email,name,password_hash,role) VALUES ('x@demo.test','Test','unused','lender')").run();
test('receipts survive appends and restart; writes and rollbacks preserve chain',()=>{
 tx(()=>moveMoney({userId:1,type:'deposit',amount:100}));const p=verify(db);
 assert.equal(p.height,1);assert.throws(()=>db.exec('UPDATE ledger SET amount=200'));assert.throws(()=>db.exec('DELETE FROM ledger_blocks'));
 assert.throws(()=>tx(()=>{moveMoney({userId:1,type:'deposit',amount:10});throw Error('rollback');}));assert.deepEqual(verify(db),p);
 tx(()=>moveMoney({userId:1,type:'withdrawal',amount:-25}));installAudit(db);assert.equal(verify(db,p).height,2);
 assert.throws(()=>verify(db,{...p,head:'f'.repeat(64)}));assert.throws(()=>verify(db,{...p,height:3}));
 db.exec('UPDATE users SET wallet_balance=90');assert.throws(()=>verify(db));db.exec('UPDATE users SET wallet_balance=75');
});
