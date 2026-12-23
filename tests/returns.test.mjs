import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateRepayment } from '../web/src/returns.js';
process.env.CREBIT_DB = ':memory:';
const { buildSchedule } = await import('../server/src/db.js');

test('lender estimate matches the server schedule', () => {
  for (const paymentFrequency of ['monthly', 'quarterly', 'bullet'])
    for (const annualRateBps of [0, 1100, 3444])
      for (const termMonths of [1, 7, 12, 24])
        for (const principal of [1, 25_000, 1_234_567]) {
          const total = buildSchedule({ principal, annualRateBps, termMonths, paymentFrequency }).reduce((s, p) => s + p.amount, 0);
          const loan = { annual_rate_bps: annualRateBps, term_months: termMonths, payment_frequency: paymentFrequency };
          assert.equal(estimateRepayment(principal, loan), total, JSON.stringify({ principal, ...loan }));
        }
});
