import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBank, seed } from '../web/src/demo/bank.js';
process.env.CREBIT_DB = ':memory:';
const svc = await import('../server/src/service.js');
const ex = await import('../server/src/exchange.js');
const { summary } = await import('../server/src/escrow.js');
const { db } = await import('../server/src/db.js');
await import('../server/src/seed.js');

const bank = createBank(), people = seed(bank);
const id = (email) => db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
const balance = (email) => db.prepare('SELECT wallet_balance AS n FROM users WHERE email = ?').get(email).n;
const demoBalance = (who) => bank.call(who, 'GET', '/api/me').user.walletBalance;

function same() {
  for (const [who, email] of [[people.meera, 'meera@crebit.test'], [people.asha, 'asha@crebit.test'], [people.grace, 'grace@crebit.test'], [people.sam, 'sam@crebit.test']]) assert.equal(demoBalance(who), balance(email), email);
  assert.deepEqual(bank.call(people.meera, 'GET', '/api/escrow'), summary('INR'));
  assert.deepEqual(bank.call(people.grace, 'GET', '/api/escrow'), summary('USD'));
  const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => (['created_at', 'user_id', 'currency', 'id', 'lend_order_id', 'borrow_order_id'].includes(k) ? undefined : v)));
  for (const [who, email] of [[people.meera, 'meera@crebit.test'], [people.asha, 'asha@crebit.test'], [people.grace, 'grace@crebit.test'], [people.sam, 'sam@crebit.test']]) {
    for (const term of [3, 6, 12, 24]) assert.deepEqual(strip(bank.call(who, 'GET', `/api/market?term=${term}`)), strip(ex.market(id(email), term)));
    const mine = (rows) => rows.map((o) => [o.id, o.status, o.remaining, o.trades.map((t) => [t.loan_id, t.amount, t.rate_bps])]);
    assert.deepEqual(mine(bank.call(who, 'GET', '/api/orders')), mine(ex.myOrders(id(email))));
  }
  const totals = (l) => [l.id, l.title, l.status, l.currency, l.amount_funded, l.amount_disbursed];
  for (const l of svc.listLoans()) assert.deepEqual(totals(bank.call(people.meera, 'GET', `/api/loans/${l.id}`)), totals(l));
}

test('the demo starts with the same loans and balances as the server', same);

test('the demo and the server agree after lending, drawing, repaying and cancelling', () => {
  const meera = id('meera@crebit.test'), asha = id('asha@crebit.test');
  const items = [{ loanId: 1, amount: 123_457 }, { loanId: 7, amount: 2_500_000 }];
  bank.call(people.meera, 'POST', '/api/loans/fund-many', { items }); svc.fundMany(meera, items);
  bank.call(people.asha, 'POST', '/api/loans/1/disburse', { amount: 25_000_001, destination: 'Demo' }); svc.disburse(1, asha, 25_000_001, 'Demo');
  bank.call(people.asha, 'POST', '/api/wallet/deposit', { amount: 777_777 }); svc.deposit(asha, 777_777);
  bank.call(people.asha, 'POST', '/api/loans/1/settle', { amount: 333_333 }); svc.settleLoan(1, asha, 333_333);
  const request = { title: 'Short', amountRequested: 5_000, annualRateBps: 900, termMonths: 3, paymentFrequency: 'monthly' };
  const loan = bank.call(people.asha, 'POST', '/api/loans', request).id; assert.equal(svc.createLoan(asha, request).id, loan);
  bank.call(people.meera, 'POST', '/api/loans/fund-many', { items: [{ loanId: loan, amount: 4_000 }] }); svc.fundLoan(loan, meera, 4_000);
  bank.call(people.asha, 'POST', `/api/loans/${loan}/cancel`); svc.cancelLoan(loan, asha);
  const order = (who, email, body) => { const q = bank.call(who, 'POST', '/api/orders/quote', body); assert.deepEqual(q, ex.quoteOrder(id(email), body)); bank.call(who, 'POST', '/api/orders', body); return ex.placeOrder(id(email), body); };
  order(people.meera, 'meera@crebit.test', { amount: 15_000_000, rateBps: 1200, termMonths: 12 });
  const waiting = order(people.meera, 'meera@crebit.test', { amount: 5_000_000, rateBps: 1300, termMonths: 12, minScore: 700 });
  order(people.asha, 'asha@crebit.test', { amount: 12_000_000, rateBps: 1300, termMonths: 12 });
  order(people.asha, 'asha@crebit.test', { amount: 2_000_000, rateBps: 1100, termMonths: 24 });
  same();
  const again = order(people.meera, 'meera@crebit.test', { amount: 1_000_000, rateBps: 2500, termMonths: 3 }); assert.equal(waiting.side, again.side);
  bank.call(people.meera, 'POST', `/api/orders/${again.id}/cancel`); ex.cancelOrder(meera, again.id);
  same();
});

test('a failed bulk loan changes nothing', () => {
  assert.throws(() => bank.call(people.meera, 'POST', '/api/loans/fund-many', { items: [{ loanId: 10, amount: 1_000 }, { loanId: 6, amount: 1_000 }] }), /No loans were funded/);
  same();
});
