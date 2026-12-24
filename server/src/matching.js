// The exchange's matching rules. Pure functions with no imports: the server and the standalone demo both use this file.
//
// Money is what trades and its price is the interest rate. A lend order sells money at a minimum rate; a borrow
// order buys it at a maximum rate. Each loan length is its own market. The best rate goes first, then the oldest
// order, and every trade happens at the rate of the order that was already waiting.
export const TERMS = [3, 6, 12, 24];
export const TICK_BPS = 25;
export const MAX_RATE_BPS = 6000;
export const LOTS = { INR: 100_000, USD: 1_000 }; // ₹1,000 and $10, in minor units

const bad = (message) => { throw Object.assign(new Error(message), { status: 400 }); };

export function checkOrder({ amount, rateBps, termMonths, minScore = null }, { currency, maxScore }) {
  if (!TERMS.includes(termMonths)) bad(`Choose a term of ${TERMS.join(', ')} months`);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount % LOTS[currency]) bad(`Enter an amount in multiples of ${currency === 'INR' ? '₹1,000' : '$10'}`);
  if (!Number.isInteger(rateBps) || rateBps < TICK_BPS || rateBps > MAX_RATE_BPS || rateBps % TICK_BPS) bad('Enter a rate from 0.25% to 60%, in steps of 0.25%');
  if (minScore != null && (!Number.isInteger(minScore) || minScore < 300 || minScore > maxScore)) bad(`Enter a minimum score from 300 to ${maxScore}`);
}

export const accepts = (lend, score) => lend.min_score == null || (score != null && score >= lend.min_score);

/** Which waiting orders `order` trades with now. Orders are { id, side, rate_bps, remaining, min_score, score }. */
export function plan(order, waiting) {
  const lending = order.side === 'lend';
  const suitable = waiting.filter((o) => {
    const [lend, borrow] = lending ? [order, o] : [o, order];
    return o.side !== order.side && o.remaining > 0 && borrow.rate_bps >= lend.rate_bps && accepts(lend, borrow.score);
  }).sort((a, b) => (lending ? b.rate_bps - a.rate_bps : a.rate_bps - b.rate_bps) || a.id - b.id);
  const fills = [];
  let left = order.remaining;
  for (const o of suitable) {
    if (left <= 0) break;
    const amount = Math.min(left, o.remaining);
    fills.push({ orderId: o.id, amount, rate_bps: o.rate_bps });
    left -= amount;
  }
  return { fills, left };
}

/** What an order would do now, without the identity of anyone on the other side. */
export function quote(order, waiting) {
  const { fills, left } = plan(order, waiting), now = order.remaining - left;
  return { now, waiting: left, averageBps: now ? Math.round(fills.reduce((s, f) => s + (f.amount / now) * f.rate_bps, 0)) : null };
}

/** The public order book for one market: totals at each rate, best first. */
export function book(orders, viewer) {
  const levels = (side) => {
    const rates = new Map();
    for (const o of orders.filter((o) => o.side === side)) {
      const level = rates.get(o.rate_bps) ?? { rate_bps: o.rate_bps, amount: 0, mine: false };
      level.amount += o.remaining; level.mine ||= o.user_id === viewer.id;
      rates.set(o.rate_bps, level);
    }
    return [...rates.values()].sort((a, b) => (side === 'lend' ? a.rate_bps - b.rate_bps : b.rate_bps - a.rate_bps));
  };
  // Borrowers see only the offers open to them, so the best rate shown is one they can really get.
  const closed = viewer.role === 'borrower' ? orders.filter((o) => o.side === 'lend' && !accepts(o, viewer.score)) : [];
  orders = orders.filter((o) => !closed.includes(o));
  return { offers: levels('lend'), bids: levels('borrow'), needsHigherScore: closed.reduce((s, o) => s + o.remaining, 0) };
}
