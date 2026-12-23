import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.CREBIT_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crebit-')), 'test.db');
process.env.JWT_SECRET = 'test-secret';

const { app } = await import('../src/index.js');
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

async function call(method, url, token, body) {
  const r = await fetch(base + url, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json() };
}

let borrower, lenderA, lenderB, loanId;

before(async () => {
  borrower = (await call('POST', '/api/auth/register', null, { email: 'b@x.com', password: 'password1', name: 'B', role: 'borrower' })).body;
  lenderA = (await call('POST', '/api/auth/register', null, { email: 'la@x.com', password: 'password1', name: 'LA', role: 'lender' })).body;
  lenderB = (await call('POST', '/api/auth/register', null, { email: 'lb@x.com', password: 'password1', name: 'LB', role: 'lender' })).body;
});

test('borrower cannot post a loan before creating a profile', async () => {
  const r = await call('POST', '/api/loans', borrower.token, { title: 'x', amountRequested: 1000, annualRateBps: 1200, termMonths: 12, paymentFrequency: 'monthly' });
  assert.equal(r.status, 400);
});

test('borrower creates credit profile', async () => {
  const r = await call('PUT', '/api/profile', borrower.token, {
    fullName: 'Asha Rao', cibilScore: 780, monthlyIncome: 9000000, employmentType: 'salaried',
    addressLine: '12 MG Road', city: 'Pune', state: 'MH', pincode: '411001', pan: 'ABCDE1234F',
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.cibil_score, 780);
});

test('borrower posts a loan request', async () => {
  const r = await call('POST', '/api/loans', borrower.token, {
    title: 'Shop expansion', amountRequested: 1_000_000, annualRateBps: 1400, termMonths: 12, paymentFrequency: 'monthly',
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'open');
  loanId = r.body.id;
});

test('lender must have funds before funding', async () => {
  const r = await call('POST', `/api/loans/${loanId}/fund`, lenderA.token, { amount: 400_000 });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /Insufficient/);
});

test('lenders deposit and fund — funds are held in escrow', async () => {
  await call('POST', '/api/wallet/deposit', lenderA.token, { amount: 1_000_000 });
  await call('POST', '/api/wallet/deposit', lenderB.token, { amount: 1_000_000 });

  let r = await call('POST', `/api/loans/${loanId}/fund`, lenderA.token, { amount: 400_000 });
  assert.equal(r.status, 200);
  assert.equal(r.body.amount_funded, 400_000);
  assert.equal(r.body.status, 'open');

  // over-funding rejected
  r = await call('POST', `/api/loans/${loanId}/fund`, lenderB.token, { amount: 700_000 });
  assert.equal(r.status, 400);

  r = await call('POST', `/api/loans/${loanId}/fund`, lenderB.token, { amount: 250_000 });
  assert.equal(r.body.amount_funded, 650_000);
  assert.equal(r.body.status, 'open');

  // lender wallet reduced immediately (money is held by exchange)
  const me = await call('GET', '/api/me', lenderA.token);
  assert.equal(me.body.user.walletBalance, 600_000);
  const loan = await call('GET', `/api/loans/${loanId}`);
  assert.equal(loan.body.amount_disbursed, 0);
});

test('borrower can disburse partially while loan is still open', async () => {
  let r = await call('POST', `/api/loans/${loanId}/disburse`, borrower.token, { amount: 300_000, destination: 'HDFC ****1234' });
  assert.equal(r.status, 200);
  assert.equal(r.body.amount_disbursed, 300_000);
  assert.equal(r.body.status, 'disbursed');
  // FIFO: lenderA's commitment has 100k left held
  const a = r.body.commitments.find((c) => c.lender_id === lenderA.user.id);
  assert.equal(a.amount_released, 300_000);
  assert.equal(a.status, 'held');

  // cannot disburse more than available (350k left)
  r = await call('POST', `/api/loans/${loanId}/disburse`, borrower.token, { amount: 400_000, destination: 'HDFC ****1234' });
  assert.equal(r.status, 400);
});

test('loan can still be topped up to full and then fully disbursed', async () => {
  let r = await call("POST", `/api/loans/${loanId}/fund`, lenderB.token, { amount: 350_000 });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'funded');
  r = await call('POST', `/api/loans/${loanId}/disburse`, borrower.token, { destination: 'HDFC ****1234' }); // all available
  assert.equal(r.status, 200);
  assert.equal(r.body.amount_disbursed, 1_000_000);
  assert.equal(r.body.status, 'disbursed');
  assert.ok(r.body.commitments.every((c) => c.status === 'released'));
});

test('borrower settles principal and lenders are repaid proportionally', async () => {
  await call('POST', '/api/wallet/deposit', borrower.token, { amount: 1_000_000 });
  let r = await call('POST', `/api/loans/${loanId}/settle`, borrower.token, {});
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'closed');

  const a = await call('GET', '/api/me', lenderA.token);
  const b = await call('GET', '/api/me', lenderB.token);
  // lenderA released 400k -> gets 400k back; lenderB released 600k -> gets 600k back
  assert.equal(a.body.user.walletBalance, 1_000_000);
  assert.equal(b.body.user.walletBalance, 1_000_000);
});

test('cancelling an open loan refunds all held commitments', async () => {
  const l = (await call('POST', '/api/loans', borrower.token, { title: 'Test', amountRequested: 500_000, annualRateBps: 1000, termMonths: 6, paymentFrequency: 'quarterly' })).body;
  await call('POST', `/api/loans/${l.id}/fund`, lenderA.token, { amount: 200_000 });
  const before = (await call('GET', '/api/me', lenderA.token)).body.user.walletBalance;
  const r = await call('POST', `/api/loans/${l.id}/cancel`, borrower.token);
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'cancelled');
  const after = (await call('GET', '/api/me', lenderA.token)).body.user.walletBalance;
  assert.equal(after, before + 200_000);
});

test('drawing in stages preserves held funds and private payout details', async () => {
  const l = (await call('POST','/api/loans',borrower.token,{title:'Staged draw',amountRequested:10000,annualRateBps:900,termMonths:7,paymentFrequency:'quarterly'})).body;
  assert.equal(l.schedule.at(-1).dueMonth,7);
  await call('POST',`/api/loans/${l.id}/fund`,lenderA.token,{amount:8000});
  const draw = (amount,token=borrower.token) => call('POST',`/api/loans/${l.id}/disburse`,token,{amount,destination:'Demo account'});
  assert.equal((await draw(2000,lenderA.token)).status,403);
  assert.equal((await draw(2000)).body.amount_disbursed,2000);
  const open = (await call('GET','/api/loans?status=open')).body;
  assert.ok(open.some(x=>x.id===l.id));
  assert.equal((await draw(2000)).body.amount_disbursed,4000);
  const detail = (await call('GET',`/api/loans/${l.id}`)).body;
  assert.ok(!Object.hasOwn(detail.disbursements[0],'destination'));
  await call('POST','/api/wallet/deposit',borrower.token,{amount:4000});
  assert.notEqual((await call('POST',`/api/loans/${l.id}/settle`,borrower.token,{amount:4000})).body.status,'closed');
  assert.equal((await draw(null)).body.amount_disbursed,8000);
});

test('funding several loans is all or nothing', async () => {
  const post = async (title) => (await call('POST', '/api/loans', borrower.token, { title, amountRequested: 5_000, annualRateBps: 1000, termMonths: 6, paymentFrequency: 'monthly' })).body.id;
  const [x, y] = [await post('X'), await post('Y')];
  const balance = async () => (await call('GET', '/api/me', lenderA.token)).body.user.walletBalance;
  const many = (items, token = lenderA.token) => call('POST', '/api/loans/fund-many', token, { items });
  const start = await balance();
  const failed = await many([{ loanId: x, amount: 1_000 }, { loanId: y, amount: 9_000 }]);
  assert.equal(failed.status, 400);
  assert.match(failed.body.error, /No loans were funded/);
  assert.equal(await balance(), start);
  assert.equal((await call('GET', `/api/loans/${x}`)).body.amount_funded, 0);
  assert.equal((await many([{ loanId: x, amount: 1 }, { loanId: x, amount: 1 }])).status, 400);
  assert.equal((await many([])).status, 400);
  assert.equal((await many([{ loanId: x, amount: 1 }], borrower.token)).status, 403);
  const ok = await many([{ loanId: x, amount: 1_000 }, { loanId: y, amount: 2_000 }]);
  assert.deepEqual(ok.body.loans.map((l) => l.amount_funded), [1_000, 2_000]);
  assert.equal(await balance(), start - 3_000);
});

test('portfolio reports principal received back', async () => {
  const lender = (await call('GET', '/api/portfolio', lenderA.token)).body;
  assert.equal(lender.commitments.find((c) => c.loan_id === loanId).loan_repaid, 400_000);
  assert.ok(lender.receivedThisMonth >= 400_000);
  const mine = (await call('GET', '/api/portfolio', borrower.token)).body;
  assert.equal(mine.loans.find((l) => l.id === loanId).amount_repaid, 1_000_000);
});

test('cleanup', () => server.close());
