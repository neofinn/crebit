// Repayment schedule for a lent amount. Mirrors buildSchedule in server/src/db.js (tests/returns.test.mjs compares them).
export function schedule(principal, { annual_rate_bps: bps, term_months: term, payment_frequency: frequency }) {
  if (principal <= 0) return [];
  if (frequency === 'bullet') return [{ n: 1, dueMonth: term, amount: principal + Math.round(principal * (bps / 10000) * (term / 12)) }];
  const period = frequency === 'quarterly' ? 3 : 1;
  const monthly = bps / 10000 / 12, rate = monthly * period;
  const n = Math.max(1, Math.ceil(term / period));
  const payment = rate === 0 ? Math.ceil(principal / n) : Math.round((principal * rate) / (1 - (1 + rate) ** -n));
  const rows = [];
  let balance = principal;
  for (let i = 1; i <= n; i++) {
    const dueMonth = Math.min(i * period, term);
    const interest = Math.round(balance * monthly * (dueMonth - (i - 1) * period));
    let part = payment - interest;
    if (i === n || part > balance) part = balance;
    balance -= part;
    rows.push({ n: i, dueMonth, amount: part + interest });
  }
  return rows;
}
export const estimateRepayment = (principal, loan) => schedule(principal, loan).reduce((s, r) => s + r.amount, 0);
