import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.CREBIT_DB = ':memory:';
process.env.NODE_ENV = 'test';
const { db, reservedFor } = await import('../src/db.js');
const svc = await import('../src/service.js');
const ex = await import('../src/exchange.js');
const { summary } = await import('../src/escrow.js');
const { verify } = await import('../src/audit.js');

let n = 0;
const R = (rupees) => rupees * 100;
const user = (role, { score, wallet, country = 'IN' } = {}) => {
  const id = Number(db.prepare("INSERT INTO users (email,name,password_hash,role,country) VALUES (?,?,'x',?,?)").run(`u${++n}@x.test`, `U${n}`, role, country).lastInsertRowid);
  if (wallet) svc.deposit(id, R(wallet));
  if (score) svc.upsertProfile(id, { fullName: 'T', cibilScore: score, monthlyIncome: 1, addressLine: '1', city: 'C', state: 'S', pincode: '1' });
  return id;
};
const place = (id, amount, rate, termMonths, minScore) => ex.placeOrder(id, { amount: R(amount), rateBps: rate * 100, termMonths, minScore });
const wallet = (id) => db.prepare('SELECT wallet_balance AS n FROM users WHERE id = ?').get(id).n;

test('a 1 lakh offer at 12% or more waits, then fills as borrowers bid', () => {
  const lender = user('lender', { wallet: 150_000 }), a = user('borrower', { score: 700 }), b = user('borrower', { score: 700 });
  assert.equal(place(lender, 100_000, 12, 12).status, 'open');
  assert.equal(wallet(lender), R(150_000)); assert.equal(reservedFor(lender), R(100_000));
  assert.equal(place(a, 30_000, 11.75, 12).trades.length, 0); // too low
  const bid = place(b, 40_000, 13, 12);
  assert.deepEqual(bid.trades.map((t) => [t.rate_bps, t.amount]), [[1200, R(40_000)]]); // the waiting order sets the rate
  const loan = svc.getLoan(bid.trades[0].loan_id);
  assert.deepEqual([loan.borrower_id, loan.commitments[0].lender_id, loan.annual_rate_bps, loan.term_months, loan.status], [b, lender, 1200, 12, 'funded']);
  assert.equal(wallet(lender), R(110_000)); assert.equal(reservedFor(lender), R(60_000));
  assert.equal(summary('INR').held, R(40_000));
  svc.disburse(loan.id, b, null, 'Demo'); svc.deposit(b, R(40_000)); svc.settleLoan(loan.id, b, null);
  assert.equal(svc.getLoan(loan.id).status, 'closed'); assert.equal(wallet(lender), R(150_000));
});

test('a new lend order takes the highest bids first, then the oldest, at the bid rates', () => {
  const [a, b, c] = [1, 2, 3].map(() => user('borrower', { score: 700 })), lender = user('lender', { wallet: 100_000 });
  place(a, 10_000, 14, 6); place(b, 10_000, 15, 6); place(c, 10_000, 14, 6);
  const input = { amount: R(25_000), rateBps: 1300, termMonths: 6 };
  assert.deepEqual(ex.quoteOrder(lender, input), { now: R(25_000), waiting: 0, averageBps: 1440 });
  const order = ex.placeOrder(lender, input);
  assert.deepEqual(order.trades.map((t) => [svc.getLoan(t.loan_id).borrower_id, t.rate_bps, t.amount]), [[b, 1500, R(10_000)], [a, 1400, R(10_000)], [c, 1400, R(5_000)]]);
  assert.equal(order.status, 'filled'); assert.equal(ex.myOrders(c)[0].remaining, R(5_000));
});

test('minimum scores, loan lengths and currencies keep orders apart', () => {
  const lender = user('lender', { wallet: 100_000 }), low = user('borrower', { score: 650 }), high = user('borrower', { score: 780 });
  place(lender, 20_000, 10, 3, 750);
  assert.equal(place(low, 5_000, 20, 3).status, 'open'); assert.equal(place(high, 5_000, 20, 24).status, 'open');
  const us = user('borrower', { score: 800, country: 'US' }); assert.equal(place(us, 5_000, 20, 3).status, 'open');
  assert.deepEqual([ex.market(low, 3).offers, ex.market(low, 3).needsHigherScore], [[], R(20_000)]);
  assert.equal(ex.market(high, 3).offers[0].amount, R(20_000));
  assert.equal(place(high, 5_000, 20, 3).trades[0].rate_bps, 1000);
});

test('reserved money cannot be spent twice, and cancelling frees it', () => {
  const lender = user('lender', { wallet: 10_000 }), borrower = user('borrower', { score: 700 });
  const order = place(lender, 8_000, 50, 24);
  assert.throws(() => svc.withdraw(lender, R(3_000)), /on offer in the market/);
  assert.throws(() => place(lender, 3_000, 50, 24), /free in your wallet/);
  const loan = svc.createLoan(borrower, { title: 'X', amountRequested: R(9_000), annualRateBps: 1000, termMonths: 6, paymentFrequency: 'monthly' });
  assert.throws(() => svc.fundLoan(loan.id, lender, R(3_000)), /on offer in the market/);
  assert.throws(() => ex.cancelOrder(borrower, order.id), /not found/);
  assert.equal(ex.cancelOrder(lender, order.id).status, 'cancelled'); assert.throws(() => ex.cancelOrder(lender, order.id), /no longer waiting/);
  svc.withdraw(lender, R(10_000)); assert.equal(wallet(lender), 0);
});

test('bad orders are refused', () => {
  const lender = user('lender', { wallet: 10_000 }), noProfile = user('borrower');
  for (const bad of [{ amount: 1 }, { amount: -R(1000) }, { amount: 1.5 }, { rateBps: 1210 }, { rateBps: 0 }, { rateBps: 6025 }, { termMonths: 7 }, { minScore: 901 }])
    assert.throws(() => ex.placeOrder(lender, { amount: R(1000), rateBps: 1200, termMonths: 12, ...bad }), (e) => e.status === 400, JSON.stringify(bad));
  assert.throws(() => place(noProfile, 1000, 12, 12), /credit profile/);
});

test('hundreds of random orders keep every balance right', () => {
  let seed = 7; const rnd = (k) => (seed = (seed * 48271) % 2147483647) % k;
  const lenders = Array.from({ length: 5 }, () => user('lender', { wallet: 500_000 })), borrowers = Array.from({ length: 5 }, (_, i) => user('borrower', { score: 600 + i * 60 }));
  for (let i = 0; i < 400; i++) {
    const lend = rnd(2), id = (lend ? lenders : borrowers)[rnd(5)];
    try { place(id, 1000 * (1 + rnd(40)), 8 + rnd(40) / 4, 12, lend && rnd(3) === 0 ? 700 : undefined); } catch (e) { assert.match(e.message, /free in your wallet/); }
    if (rnd(6) === 0) { const open = ex.myOrders(id).find((o) => o.status === 'open'); if (open) ex.cancelOrder(id, open.id); }
  }
  for (const id of lenders) { assert.ok(wallet(id) >= reservedFor(id)); assert.equal(wallet(id) + svc.lenderPortfolio(id).commitments.reduce((s, c) => s + c.amount, 0), R(500_000)); }
  for (const o of db.prepare('SELECT * FROM orders').all()) assert.equal(db.prepare('SELECT COALESCE(SUM(amount),0) AS n FROM trades WHERE lend_order_id = ? OR borrow_order_id = ?').get(o.id, o.id).n, o.amount - o.remaining);
  // Nothing left waiting could have traded.
  const open = db.prepare("SELECT o.*, p.cibil_score AS score FROM orders o LEFT JOIN profiles p ON p.user_id = o.user_id WHERE o.status = 'open'").all();
  for (const l of open.filter((o) => o.side === 'lend')) for (const b of open.filter((o) => o.side === 'borrow' && o.term_months === l.term_months && o.currency === l.currency)) assert.ok(b.rate_bps < l.rate_bps || (l.min_score && b.score < l.min_score));
  assert.equal(summary('INR').reconciled, true); verify(db);
});
