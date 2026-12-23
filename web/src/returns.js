// Estimated repayment for a lent amount. Mirrors buildSchedule in server/src/db.js (tests/returns.test.mjs compares them).
export function estimateRepayment(principal, { annual_rate_bps: bps, term_months: term, payment_frequency: frequency }) {
  if (principal <= 0) return 0;
  if (frequency === 'bullet') return principal + Math.round(principal * (bps / 10000) * (term / 12));
  const period = frequency === 'quarterly' ? 3 : 1;
  const monthly = bps / 10000 / 12, rate = monthly * period;
  const n = Math.max(1, Math.ceil(term / period));
  const payment = rate === 0 ? Math.ceil(principal / n) : Math.round((principal * rate) / (1 - (1 + rate) ** -n));
  let balance = principal, total = 0;
  for (let i = 1; i <= n; i++) {
    const interest = Math.round(balance * monthly * (Math.min(i * period, term) - (i - 1) * period));
    let part = payment - interest;
    if (i === n || part > balance) part = balance;
    balance -= part; total += part + interest;
  }
  return total;
}
