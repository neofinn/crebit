// Calendar anniversary clamped to the last day of the target month, in UTC.
export function remainingTerm(loan, now = Date.now()) {
  if (!loan.disbursed_at) return `${loan.term_months} mo`;
  const start = new Date(loan.disbursed_at.replace(' ', 'T') + 'Z');
  const maturity = new Date(start);
  maturity.setUTCDate(1);
  maturity.setUTCMonth(start.getUTCMonth() + loan.term_months);
  const last = new Date(Date.UTC(maturity.getUTCFullYear(), maturity.getUTCMonth()+1, 0)).getUTCDate();
  maturity.setUTCDate(Math.min(last, start.getUTCDate()));
  const days = Math.ceil((maturity.getTime() - now) / 86400000);
  return days <= 0 ? 'Term ended' : `${days} ${days === 1 ? 'day' : 'days'}`;
}
