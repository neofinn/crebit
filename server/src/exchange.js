import { db, tx, reservedFor } from './db.js';
import { createLoan, fundLoan } from './service.js';
import { marketOf } from './markets.js';
import { TERMS, TICK_BPS, LOTS, checkOrder, plan, quote, book } from './matching.js';

const err = (status, message) => Object.assign(new Error(message), { status });

function trader(userId) {
  const u = db.prepare('SELECT u.id, u.role, u.country, u.wallet_balance, p.user_id AS has_profile, p.cibil_score AS score FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?').get(userId);
  if (!u) throw err(404, 'Account not found');
  return { ...u, side: u.role === 'lender' ? 'lend' : 'borrow', market: marketOf(u.country) };
}
const waitingIn = (currency, term) => db.prepare(`
  SELECT o.*, p.cibil_score AS score FROM orders o LEFT JOIN profiles p ON p.user_id = o.user_id
  WHERE o.currency = ? AND o.term_months = ? AND o.status = 'open'`).all(currency, term);

function check(me, input) {
  const { amount, rateBps, termMonths, minScore = null } = input ?? {};
  if (me.side === 'borrow' && !me.has_profile) throw err(400, 'Set up your credit profile before you borrow');
  if (me.side === 'borrow' && minScore != null) throw err(400, 'Only lenders can set a minimum score');
  checkOrder({ amount, rateBps, termMonths, minScore }, me.market);
  return { side: me.side, rate_bps: rateBps, remaining: amount, min_score: minScore, score: me.score, term_months: termMonths };
}

/** What an order would do if it were placed now. Changes nothing. */
export function quoteOrder(userId, input) {
  const me = trader(userId), order = check(me, input);
  return quote(order, waitingIn(me.market.currency, order.term_months));
}

/** Place an order, trade whatever matches, and leave the rest waiting. All of it happens or none of it does. */
export function placeOrder(userId, input) {
  return tx(() => {
    const me = trader(userId), order = check(me, input), { currency } = me.market;
    if (me.side === 'lend' && order.remaining > me.wallet_balance - reservedFor(userId)) throw err(400, "You don't have that much free in your wallet");
    const waiting = waitingIn(currency, order.term_months);
    const id = Number(db.prepare('INSERT INTO orders (user_id, side, currency, term_months, rate_bps, amount, remaining, min_score) VALUES (?,?,?,?,?,?,?,?)')
      .run(userId, me.side, currency, order.term_months, order.rate_bps, order.remaining, order.remaining, order.min_score).lastInsertRowid);
    for (const fill of plan(order, waiting).fills) {
      const other = waiting.find((o) => o.id === fill.orderId);
      const [lend, borrow] = me.side === 'lend' ? [{ id, user_id: userId }, other] : [other, { id, user_id: userId }];
      // Take it off both orders first: that frees the lender's reserved money for escrow.
      for (const o of [lend, borrow]) db.prepare("UPDATE orders SET remaining = remaining - ?, status = CASE WHEN remaining = ? THEN 'filled' ELSE 'open' END WHERE id = ?").run(fill.amount, fill.amount, o.id);
      const loan = createLoan(borrow.user_id, { title: `${order.term_months}-month market loan`, amountRequested: fill.amount, annualRateBps: fill.rate_bps, termMonths: order.term_months, paymentFrequency: 'monthly' });
      fundLoan(loan.id, lend.user_id, fill.amount);
      db.prepare('INSERT INTO trades (lend_order_id, borrow_order_id, loan_id, currency, term_months, rate_bps, amount) VALUES (?,?,?,?,?,?,?)')
        .run(lend.id, borrow.id, loan.id, currency, order.term_months, fill.rate_bps, fill.amount);
    }
    return myOrders(userId).find((o) => o.id === id);
  });
}

export function cancelOrder(userId, orderId) {
  return tx(() => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order || order.user_id !== userId) throw err(404, 'Order not found');
    if (order.status !== 'open') throw err(400, 'This order is no longer waiting');
    db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(orderId);
    return myOrders(userId).find((o) => o.id === orderId);
  });
}

export function myOrders(userId) {
  const trades = db.prepare('SELECT loan_id, rate_bps, amount FROM trades WHERE lend_order_id = ? OR borrow_order_id = ? ORDER BY id');
  return db.prepare('SELECT id, side, term_months, rate_bps, amount, remaining, min_score, status, created_at FROM orders WHERE user_id = ? ORDER BY id DESC').all(userId)
    .map((o) => ({ ...o, trades: trades.all(o.id, o.id) }));
}

/** One market's order book and recent trades, with no names or account numbers. */
export function market(userId, term) {
  if (!TERMS.includes(term)) throw err(400, 'Unknown term');
  const me = trader(userId), { currency } = me.market;
  const trades = db.prepare('SELECT id, rate_bps, amount, created_at FROM trades WHERE currency = ? AND term_months = ? ORDER BY id DESC LIMIT 20');
  return {
    term, currency, lot: LOTS[currency], tickBps: TICK_BPS,
    terms: TERMS.map((t) => ({ term: t, lastBps: trades.get(currency, t)?.rate_bps ?? null })),
    ...book(waitingIn(currency, term), me),
    trades: trades.all(currency, term),
  };
}
