// In-page stand-in for the Crebit server, used only by the standalone demo. Holds everything in memory and
// follows the rules in server/src/service.js and escrow.js. The real app never loads this file.
import { MARKETS, marketFor } from '../markets.js';
import { moneyIn } from '../api.js';
import { schedule } from '../returns.js';
import { TERMS, TICK_BPS, LOTS, checkOrder, plan, quote, book } from '../../../server/src/matching.js';
import { TRADERS, ORDERS } from '../../../server/src/seed-market.js';

const fail = (message) => { throw new Error(message); };
const whole = (n) => Number.isSafeInteger(n) && n > 0;
const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0);

export function createBank(saved) {
  let s = saved ?? { users: [], profiles: {}, loans: [], commitments: [], escrow: [], ledger: [], payments: [], draws: [] };
  s.orders ??= []; s.trades ??= []; // state saved before the exchange existed
  const user = (id) => s.users.find((u) => u.id === id) ?? fail('Account not found');
  const loanOf = (id) => s.loans.find((l) => l.id === id) ?? fail('Loan not found');
  const add = (rows, row) => { rows.push({ id: rows.length + 1, created_at: now(), ...row }); return rows.at(-1); };
  /** Undo every change if any step fails, like a database transaction. */
  const tx = (fn) => { const before = structuredClone(s); try { return fn(); } catch (e) { s = before; throw e; } };

  function move(userId, loanId, type, amount, note) {
    const u = user(userId), next = u.walletBalance + amount;
    if (next < 0) fail('Insufficient wallet balance');
    if (amount < 0 && next < onOffer(userId)) fail('Some of that money is on offer in the market. Cancel an order to free it');
    u.walletBalance = next;
    add(s.ledger, { user_id: userId, loan_id: loanId, type, amount, balance_after: next, note });
  }
  const heldFor = (loanId) => sum(s.escrow.filter((e) => e.loan_id === loanId), (e) => e.amount);
  const record = (c, l, kind, amount) => add(s.escrow, { commitment_id: c.id, loan_id: l.id, currency: l.currency, kind, amount });

  const publicLoan = (l) => {
    const b = user(l.borrower_id), p = s.profiles[b.id] ?? {};
    return { ...l, borrower_name: b.name, cibil_score: p.cibil_score, city: p.city, state: p.state, monthly_income: p.monthly_income, employment_type: p.employment_type };
  };
  const detail = (id) => {
    const l = loanOf(id), mine = (rows) => rows.filter((r) => r.loan_id === id);
    return {
      ...publicLoan(l), payments: mine(s.payments), disbursements: mine(s.draws), schedule: schedule(l.amount_disbursed || l.amount_requested, l),
      commitments: mine(s.commitments).map((c) => ({ ...c, lender_name: user(c.lender_id).name })).reverse(),
    };
  };
  const ownLoan = (id, me) => { const l = loanOf(id); if (l.borrower_id !== me) fail('Only the borrower can do this'); return l; };

  function saveProfile(me, f) {
    const m = marketFor(user(me).currency);
    if (!Number.isInteger(f.cibilScore) || f.cibilScore < 300 || f.cibilScore > m.maxScore || !Number.isSafeInteger(f.monthlyIncome) || f.monthlyIncome < 0) fail(`Enter a valid self-reported ${m.scoreText} (300–${m.maxScore}) and monthly income`);
    if (!f.fullName || !f.addressLine || !f.city || !f.state || !f.pincode) fail('Missing required address fields');
    return (s.profiles[me] = {
      full_name: f.fullName, dob: f.dob, pan: f.pan, cibil_score: f.cibilScore, monthly_income: f.monthlyIncome, employment_type: f.employmentType,
      employer: f.employer, address_line: f.addressLine, city: f.city, state: f.state, pincode: f.pincode, existing_emi: f.existingEmi ?? 0,
    });
  }
  function post(me, f) {
    if (user(me).role !== 'borrower') fail('Only borrowers can post loan requests');
    if (!s.profiles[me]) fail('Complete your borrower profile before posting a loan request');
    if (!f.title?.trim()) fail('Title is required');
    if (!whole(f.amountRequested)) fail('Invalid amount');
    if (!Number.isInteger(f.annualRateBps) || f.annualRateBps < 0 || f.annualRateBps > 6000) fail('Interest rate must be between 0% and 60%');
    if (!Number.isInteger(f.termMonths) || f.termMonths < 1 || f.termMonths > 360) fail('Invalid term');
    const l = add(s.loans, { borrower_id: me, title: f.title.trim(), purpose: f.purpose ?? '', amount_requested: f.amountRequested, amount_funded: 0, amount_disbursed: 0, annual_rate_bps: f.annualRateBps, term_months: f.termMonths, payment_frequency: f.paymentFrequency, status: 'open', currency: user(me).currency, disbursed_at: null });
    return detail(l.id);
  }
  function fund(me, id, amount) {
    const l = loanOf(id), gap = l.amount_requested - l.amount_funded;
    if (user(me).role !== 'lender') fail('Only lenders can fund loans');
    if (!whole(amount)) fail('Enter a valid amount');
    if (user(me).currency !== l.currency) fail(`This loan is in ${l.currency}. You can only fund loans in your own currency`);
    if (!['open', 'disbursed'].includes(l.status) || gap <= 0) fail('This loan is no longer accepting funding');
    if (amount > gap) fail(`You can fund at most ${moneyIn(l.currency)(gap)} (remaining gap)`);
    move(me, id, 'escrow_hold', -amount, `Committed to loan #${id}`);
    record(add(s.commitments, { loan_id: id, lender_id: me, amount, amount_released: 0, status: 'held' }), l, 'hold', amount);
    l.amount_funded += amount;
    if (l.amount_funded === l.amount_requested) l.status = 'funded';
    return detail(id);
  }
  function fundMany(me, items) {
    if (!Array.isArray(items) || !items.length || items.length > 100) fail('Choose between 1 and 100 loans');
    if (new Set(items.map((i) => i.loanId)).size !== items.length) fail('Each loan can be chosen only once');
    return { loans: items.map((i) => { try { return fund(me, i.loanId, i.amount); } catch (e) { return fail(`Loan #${i.loanId}: ${e.message}. No loans were funded`); } }) };
  }
  function draw(me, id, amount, destination) {
    const l = ownLoan(id, me), held = heldFor(id), take = amount ?? held;
    if (held <= 0) fail('No funds are available yet. Wait for lenders to fund this loan');
    if (!whole(take)) fail('Invalid amount');
    if (take > held) fail(`Only ${moneyIn(l.currency)(held)} is available for disbursement right now`);
    if (!destination?.trim()) fail('Choose a destination');
    let left = take;
    for (const c of s.commitments.filter((c) => c.loan_id === id && c.status === 'held')) {
      const part = Math.min(left, c.amount - c.amount_released);
      if (part <= 0) continue;
      c.amount_released += part; left -= part;
      if (c.amount_released === c.amount) c.status = 'released';
      add(s.ledger, { user_id: c.lender_id, loan_id: id, type: 'principal_outstanding', amount: part, balance_after: null, note: `Released to borrower on loan #${id}` });
      record(c, l, 'release', -part);
    }
    add(s.draws, { loan_id: id, amount: take });
    l.amount_disbursed += take; l.status = 'disbursed'; l.disbursed_at ??= now();
    return detail(id);
  }
  function settle(me, id, amount) {
    const l = ownLoan(id, me);
    const due = l.amount_disbursed - sum(s.payments.filter((p) => p.loan_id === id), (p) => p.amount), pay = amount ?? due;
    if (due <= 0) fail('Nothing outstanding');
    if (!whole(pay)) fail('Invalid amount');
    if (pay > due) fail('Amount exceeds outstanding principal');
    move(me, id, 'settlement_payment', -pay, `Principal repayment loan #${id}`);
    const lenders = [...new Set(s.commitments.filter((c) => c.loan_id === id).map((c) => c.lender_id))].map((lender) => ({
      lender, due: sum(s.commitments.filter((c) => c.loan_id === id && c.lender_id === lender), (c) => c.amount_released) - repaid(lender, id),
    })).filter((x) => x.due > 0).map((x) => ({ ...x, share: Number((BigInt(pay) * BigInt(x.due)) / BigInt(due)), rest: Number((BigInt(pay) * BigInt(x.due)) % BigInt(due)) }))
      .sort((a, b) => b.rest - a.rest || a.lender - b.lender);
    let extra = pay - sum(lenders, (x) => x.share);
    for (const x of lenders) { const share = x.share + (extra-- > 0 ? 1 : 0); if (share) move(x.lender, id, 'principal_repaid', share, `Principal returned, loan #${id}`); }
    add(s.payments, { loan_id: id, borrower_id: me, amount: pay, kind: 'settlement' });
    if (pay === due && l.amount_funded === l.amount_disbursed) l.status = 'closed';
    return detail(id);
  }
  function cancel(me, id) {
    const l = ownLoan(id, me);
    if (l.amount_disbursed || !['open', 'funded'].includes(l.status)) fail('Only open loans (not yet disbursed) can be cancelled');
    for (const c of s.commitments.filter((c) => c.loan_id === id && c.status === 'held')) {
      c.status = 'refunded';
      move(c.lender_id, id, 'escrow_refund', c.amount, 'Loan cancelled, held funds returned');
      record(c, l, 'refund', -c.amount);
    }
    l.status = 'cancelled'; l.amount_funded = 0;
    return detail(id);
  }
  const repaid = (lender, loanId) => sum(s.ledger.filter((g) => g.user_id === lender && g.loan_id === loanId && g.type === 'principal_repaid'), (g) => g.amount);

  function portfolio(me) {
    if (user(me).role === 'borrower') return { loans: s.loans.filter((l) => l.borrower_id === me).map((l) => ({ ...publicLoan(l), amount_repaid: sum(s.payments.filter((p) => p.loan_id === l.id), (p) => p.amount) })).reverse() };
    const month = now().slice(0, 7);
    return {
      commitments: s.commitments.filter((c) => c.lender_id === me).map((c) => { const l = publicLoan(loanOf(c.loan_id)); return { ...c, title: l.title, loan_status: l.status, annual_rate_bps: l.annual_rate_bps, term_months: l.term_months, borrower_name: l.borrower_name, loan_repaid: repaid(me, l.id) }; }).reverse(),
      receivedThisMonth: sum(s.ledger.filter((g) => g.user_id === me && g.type === 'principal_repaid' && g.created_at.startsWith(month)), (g) => g.amount),
    };
  }
  function escrow(currency) {
    const rows = s.escrow.filter((e) => e.currency === currency), of = (kind) => Math.abs(sum(rows.filter((e) => e.kind === kind), (e) => e.amount));
    const owed = sum(s.commitments.filter((c) => c.status === 'held' && loanOf(c.loan_id).currency === currency), (c) => c.amount - c.amount_released);
    const held = sum(rows, (e) => e.amount);
    return { currency, simulated: true, held, received: of('hold'), released: of('release'), refunded: of('refund'), reconciled: held === owed };
  }

  const onOffer = (id) => sum(s.orders.filter((o) => o.user_id === id && o.side === 'lend' && o.status === 'open'), (o) => o.remaining);
  const account = (id) => ({ ...user(id), onOffer: onOffer(id), available: user(id).walletBalance - onOffer(id) });
  const waitingIn = (currency, term) => s.orders.filter((o) => o.currency === currency && o.term_months === term && o.status === 'open').map((o) => ({ ...o, score: s.profiles[o.user_id]?.cibil_score ?? null }));
  function checked(me, { amount, rateBps, termMonths, minScore = null }) {
    const u = user(me), side = u.role === 'lender' ? 'lend' : 'borrow';
    if (side === 'borrow' && !s.profiles[me]) fail('Set up your credit profile before you borrow');
    checkOrder({ amount, rateBps, termMonths, minScore }, marketFor(u.currency));
    return { side, rate_bps: rateBps, remaining: amount, min_score: minScore, score: s.profiles[me]?.cibil_score ?? null, term_months: termMonths, currency: u.currency };
  }
  const myOrders = (me) => s.orders.filter((o) => o.user_id === me).map((o) => ({ ...o, trades: s.trades.filter((t) => o.id === (o.side === 'lend' ? t.lend_order_id : t.borrow_order_id)) })).reverse();
  function place(me, input) {
    const { score, ...order } = checked(me, input);
    if (order.side === 'lend' && order.remaining > account(me).available) fail("You don't have that much free in your wallet");
    const waiting = waitingIn(order.currency, order.term_months);
    const mine = add(s.orders, { user_id: me, ...order, amount: order.remaining, status: 'open' });
    for (const f of plan({ ...order, score }, waiting).fills) {
      const other = s.orders.find((o) => o.id === f.orderId), [lend, borrow] = order.side === 'lend' ? [mine, other] : [other, mine];
      for (const o of [lend, borrow]) { o.remaining -= f.amount; if (!o.remaining) o.status = 'filled'; }
      const loan = post(borrow.user_id, { title: `${order.term_months}-month market loan`, amountRequested: f.amount, annualRateBps: f.rate_bps, termMonths: order.term_months, paymentFrequency: 'monthly' });
      fund(lend.user_id, loan.id, f.amount);
      add(s.trades, { lend_order_id: lend.id, borrow_order_id: borrow.id, loan_id: loan.id, currency: order.currency, term_months: order.term_months, rate_bps: f.rate_bps, amount: f.amount });
    }
    return myOrders(me).find((o) => o.id === mine.id);
  }
  function cancelOrder(me, id) {
    const o = s.orders.find((o) => o.id === id && o.user_id === me) ?? fail('Order not found');
    if (o.status !== 'open') fail('This order is no longer waiting');
    o.status = 'cancelled';
    return myOrders(me).find((x) => x.id === id);
  }
  function market(me, term) {
    const u = user(me), { currency } = u, trades = (t) => s.trades.filter((x) => x.currency === currency && x.term_months === t).reverse();
    return {
      term, currency, lot: LOTS[currency], tickBps: TICK_BPS, terms: TERMS.map((t) => ({ term: t, lastBps: trades(t)[0]?.rate_bps ?? null })),
      ...book(waitingIn(currency, term), { id: me, role: u.role, score: s.profiles[me]?.cibil_score ?? null }),
      trades: trades(term).slice(0, 20).map(({ id, rate_bps, amount, created_at }) => ({ id, rate_bps, amount, created_at })),
    };
  }

  function request(me, method, url, body = {}) {
    const { pathname, searchParams: q } = new URL(url, 'http://demo');
    const [, , root, id, action] = pathname.split('/'), key = `${method} ${root}`;
    if (key === 'GET me') return { user: account(me), profile: s.profiles[me] ?? null };
    if (key === 'GET market') return market(me, Number(q.get('term')));
    if (key === 'GET orders') return myOrders(me);
    if (key === 'POST orders') {
      if (id === 'quote') { const o = checked(me, body); return quote(o, waitingIn(o.currency, o.term_months)); }
      return id ? cancelOrder(me, Number(id)) : place(me, body);
    }
    if (key === 'GET portfolio') return portfolio(me);
    if (key === 'GET escrow') return escrow(user(me).currency);
    if (key === 'PUT profile') return saveProfile(me, body);
    if (key === 'GET wallet') return s.ledger.filter((g) => g.user_id === me).reverse();
    if (key === 'POST wallet') {
      if (!whole(body.amount)) fail('Enter a valid amount');
      return id === 'deposit' ? move(me, null, 'deposit', body.amount, 'Wallet top-up') : move(me, null, 'withdrawal', -body.amount, 'Wallet withdrawal');
    }
    if (key === 'GET loans') return id ? detail(Number(id)) : s.loans.filter((l) => ['open', 'disbursed'].includes(l.status) && l.amount_requested > l.amount_funded && (!q.get('currency') || l.currency === q.get('currency'))).map(publicLoan).reverse();
    if (key === 'POST loans') {
      if (!id) return post(me, body);
      if (id === 'fund-many') return fundMany(me, body.items);
      const loan = Number(id);
      if (action === 'disburse') return draw(me, loan, body.amount, body.destination);
      if (action === 'settle') return settle(me, loan, body.amount);
      if (action === 'cancel') return cancel(me, loan);
    }
    return fail('Not available in this demo');
  }

  return {
    call: (me, method, url, body) => structuredClone(tx(() => request(me, method, url, body)) ?? {}),
    addUser: (name, role, country) => add(s.users, { name, role, country, currency: MARKETS[country].currency, email: `${name.split(' ')[0].toLowerCase()}@crebit.test`, walletBalance: 0 }).id,
    snapshot: () => s,
  };
}

/** The same fictional people and loans as server/src/seed.js. */
export function seed(bank) {
  const { addUser, call } = bank;
  const profile = (id, fullName, cibilScore, monthlyIncome, city, state, pincode, extra) => call(id, 'PUT', '/api/profile', { fullName, cibilScore, monthlyIncome, city, state, pincode, addressLine: '1 Example Street', employmentType: 'self_employed', employer: 'Own business', ...extra });
  const post = (id, title, amountRequested, annualRateBps, termMonths, paymentFrequency, purpose = '') => call(id, 'POST', '/api/loans', { title, purpose, amountRequested, annualRateBps, termMonths, paymentFrequency }).id;
  const lend = (id, loanId, amount) => call(id, 'POST', '/api/loans/fund-many', { items: [{ loanId, amount }] });
  const deposit = (id, amount) => call(id, 'POST', '/api/wallet/deposit', { amount });
  const draw = (id, loan, amount = null) => call(id, 'POST', `/api/loans/${loan}/disburse`, { amount, destination: 'Demo account' });
  const settle = (id, loan, amount = null) => call(id, 'POST', `/api/loans/${loan}/settle`, { amount });

  const asha = addUser('Asha Rao', 'borrower', 'IN'), rohit = addUser('Rohit Mehta', 'borrower', 'IN');
  const meera = addUser('Meera Iyer', 'lender', 'IN'), vikram = addUser('Vikram Shah', 'lender', 'IN');
  const sam = addUser('Sam Carter', 'borrower', 'US'), grace = addUser('Grace Lee', 'lender', 'US');
  profile(asha, 'Asha Rao', 780, 9_000_000, 'Pune', 'Maharashtra', '411001', { existingEmi: 1_200_000 });
  profile(rohit, 'Rohit Mehta', 710, 6_500_000, 'Mumbai', 'Maharashtra', '400050');
  profile(sam, 'Sam Carter', 735, 620_000, 'Austin', 'Texas', '78701', { employmentType: 'business' });
  deposit(meera, 100_000_000); deposit(vikram, 100_000_000); deposit(grace, 5_000_000);

  const shop = post(asha, 'Shop expansion', 50_000_000, 1400, 24, 'monthly', 'Extending our garment shop in Pune by 400 sq ft. Stock and fit-out.');
  lend(meera, shop, 20_000_000); lend(vikram, shop, 10_000_000);
  const van = post(rohit, 'Delivery van', 30_000_000, 1650, 18, 'monthly', 'A second delivery van for our wholesale business.');
  lend(meera, van, 15_000_000); lend(vikram, van, 15_000_000);
  const stock = post(asha, 'Working capital for festival season', 40_000_000, 1200, 12, 'quarterly', 'Inventory for Diwali season.');
  lend(meera, stock, 25_000_000); lend(vikram, stock, 15_000_000); draw(asha, stock, 24_000_000);
  const machine = post(rohit, 'Equipment upgrade', 10_000_000, 1500, 12, 'bullet', 'New packaging machine.');
  lend(meera, machine, 10_000_000); draw(rohit, machine); deposit(rohit, 3_000_000); settle(rohit, machine, 3_000_000);
  const laptop = post(asha, 'Laptop for work', 8_000_000, 1100, 6, 'monthly');
  lend(vikram, laptop, 8_000_000); draw(asha, laptop); deposit(asha, 8_000_000); settle(asha, laptop);
  const roaster = post(sam, 'Coffee roaster', 1_200_000, 1100, 24, 'monthly', 'A larger roaster for our cafe.');
  lend(grace, roaster, 500_000); draw(sam, roaster, 200_000);

  for (const [name, country, score, city, state, pincode, title, amount, bps, term, frequency, funded] of [
    ['Anita Das', 'IN', 742, 'Kolkata', 'West Bengal', '700001', 'Tailoring machines', 10_000_000, 1250, 12, 'quarterly', 7_500_000],
    ['Imran Sheikh', 'IN', 764, 'Hyderabad', 'Telangana', '500001', 'Bakery oven', 15_000_000, 1575, 6, 'monthly', 9_000_000],
    ['Kavya Nair', 'IN', 801, 'Kochi', 'Kerala', '682001', 'Course fees', 8_000_000, 1100, 9, 'bullet', 2_000_000],
    ['Dev Patel', 'IN', 718, 'Surat', 'Gujarat', '395003', 'Solar panels', 20_000_000, 1725, 18, 'monthly', 0],
    ['Maria Lopez', 'US', 702, 'Denver', 'Colorado', '80202', 'Food truck repair', 450_000, 1325, 12, 'monthly', 0],
    ['Ben Wright', 'US', 768, 'Portland', 'Oregon', '97201', 'Workshop tools', 300_000, 950, 6, 'quarterly', 0],
  ]) {
    const id = addUser(name, 'borrower', country);
    profile(id, name, score, country === 'IN' ? 5_500_000 : 480_000, city, state, pincode);
    const loan = post(id, title, amount, bps, term, frequency);
    if (funded) lend(vikram, loan, funded);
  }
  seedMarket(bank);
  return { meera, asha, grace, sam };
}

export function seedMarket({ addUser, call }) {
  const ids = {};
  for (const [name, role, country, cibilScore, wallet] of TRADERS) {
    const id = ids[name.split(' ')[0]] = addUser(name, role, country), india = country === 'IN';
    if (role === 'lender') call(id, 'POST', '/api/wallet/deposit', { amount: wallet });
    else call(id, 'PUT', '/api/profile', { fullName: name, cibilScore, monthlyIncome: india ? 6_000_000 : 520_000, employmentType: 'self_employed', addressLine: '1 Example Street', city: india ? 'Jaipur' : 'Columbus', state: india ? 'Rajasthan' : 'Ohio', pincode: india ? '302001' : '43004' });
  }
  for (const [who, termMonths, amount, rate, minScore] of ORDERS) call(ids[who], 'POST', '/api/orders', { termMonths, amount: amount * 100, rateBps: rate * 100, minScore });
}
