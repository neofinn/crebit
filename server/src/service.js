import { db, tx, moveMoney, buildSchedule } from './db.js';
import * as escrow from './escrow.js';
import { marketOf, isCurrency, formatMoney } from './markets.js';

const err = (status, message) => Object.assign(new Error(message), { status });
const marketFor = (userId) => marketOf(db.prepare('SELECT country FROM users WHERE id = ?').get(userId)?.country);

/* ------------------------------------------------------------------ */
/* Wallets                                                             */
/* ------------------------------------------------------------------ */

export function deposit(userId, amount, note = 'Wallet top-up') {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw err(400, 'Amount must be a positive whole number of paise or cents');
  return tx(() => moveMoney({ userId, type: 'deposit', amount, note }));
}

export function withdraw(userId, amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw err(400, 'Amount must be a positive whole number of paise or cents');
  return tx(() => moveMoney({ userId, type: 'withdrawal', amount: -amount, note: 'Wallet withdrawal' }));
}

/* ------------------------------------------------------------------ */
/* Loans                                                               */
/* ------------------------------------------------------------------ */

const PAYMENT_FREQUENCIES = ['monthly', 'quarterly', 'bullet'];

export function createLoan(borrowerId, input) {
  const {
    title, purpose = '', amountRequested, annualRateBps, termMonths,
    paymentFrequency, minCreditScore = null,
  } = input;
  if (!title || !title.trim()) throw err(400, 'Title is required');
  if (!Number.isSafeInteger(amountRequested) || amountRequested <= 0) throw err(400, 'Invalid amount');
  if (!Number.isInteger(annualRateBps) || annualRateBps < 0 || annualRateBps > 6000)
    throw err(400, 'Interest rate must be between 0% and 60%');
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 360) throw err(400, 'Invalid term');
  if (!PAYMENT_FREQUENCIES.includes(paymentFrequency)) throw err(400, 'Invalid payment frequency');
  const { currency, maxScore } = marketFor(borrowerId);
  if (minCreditScore != null && (!Number.isInteger(minCreditScore) || minCreditScore < 300 || minCreditScore > maxScore))
    throw err(400, 'Invalid minimum credit score');

  const profile = db.prepare('SELECT cibil_score FROM profiles WHERE user_id = ?').get(borrowerId);
  if (!profile) throw err(400, 'Complete your borrower profile before posting a loan request');

  const info = db.prepare(`
    INSERT INTO loans (borrower_id, title, purpose, amount_requested, annual_rate_bps, term_months, payment_frequency, min_credit_score, currency)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(borrowerId, title.trim(), purpose, amountRequested, annualRateBps, termMonths, paymentFrequency, minCreditScore, currency);
  return getLoan(info.lastInsertRowid);
}

export function getLoan(id) {
  const loan = db.prepare(`
    SELECT l.*, u.name AS borrower_name, p.cibil_score, p.city, p.state, p.monthly_income, p.employment_type, p.kyc_status
    FROM loans l
    JOIN users u ON u.id = l.borrower_id
    LEFT JOIN profiles p ON p.user_id = l.borrower_id
    WHERE l.id = ?
  `).get(id);
  if (!loan) throw err(404, 'Loan not found');
  loan.commitments = db.prepare(`
    SELECT c.id, c.lender_id, u.name AS lender_name, c.amount, c.amount_released, c.status, c.created_at
    FROM commitments c JOIN users u ON u.id = c.lender_id
    WHERE c.loan_id = ? ORDER BY c.created_at DESC
  `).all(id);
  loan.disbursements = db.prepare('SELECT id, amount, created_at FROM disbursements WHERE loan_id = ? ORDER BY id').all(id);
  loan.payments = db.prepare('SELECT * FROM payments WHERE loan_id = ? ORDER BY id').all(id);
  loan.schedule = buildSchedule({
    principal: loan.amount_disbursed || loan.amount_requested,
    annualRateBps: loan.annual_rate_bps,
    termMonths: loan.term_months,
    paymentFrequency: loan.payment_frequency,
  });
  return loan;
}

export function listLoans({ status, borrowerId, currency } = {}) {
  if (currency && !isCurrency(currency)) throw err(400, 'Unknown currency');
  const where = [];
  const params = [];
  if (status === 'open') { where.push("l.status IN ('open','disbursed') AND l.amount_requested > l.amount_funded"); }
  else if (status) { where.push('l.status = ?'); params.push(status); }
  if (borrowerId) { where.push('l.borrower_id = ?'); params.push(borrowerId); }
  if (currency) { where.push('l.currency = ?'); params.push(currency); }
  const sql = `
    SELECT l.*, u.name AS borrower_name, p.cibil_score, p.city, p.state
    FROM loans l JOIN users u ON u.id = l.borrower_id
    LEFT JOIN profiles p ON p.user_id = l.borrower_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY l.created_at DESC, l.id DESC`;
  return db.prepare(sql).all(...params);
}

export function cancelLoan(loanId, borrowerId) {
  return tx(() => {
    const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
    if (!loan) throw err(404, 'Loan not found');
    if (loan.borrower_id !== borrowerId) throw err(403, 'Only the borrower can cancel this loan');
    if (loan.amount_disbursed !== 0 || !['open','funded'].includes(loan.status)) throw err(400, 'Only open loans (not yet disbursed) can be cancelled');
    escrow.refund(loan);
    db.prepare("UPDATE loans SET status = 'cancelled', amount_funded = 0, closed_at = datetime('now') WHERE id = ?").run(loanId);
    return getLoan(loanId);
  });
}

/* ------------------------------------------------------------------ */
/* Funding — lender money is held by the exchange in escrow            */
/* ------------------------------------------------------------------ */

export function fundLoan(loanId, lenderId, amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw err(400, 'Amount must be a positive whole number of paise or cents');
  return tx(() => {
    const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
    if (!loan) throw err(404, 'Loan not found');
    if (loan.borrower_id === lenderId) throw err(400, 'You cannot fund your own loan');
    if (marketFor(lenderId)?.currency !== loan.currency) throw err(400, `This loan is in ${loan.currency}. You can only fund loans in your own currency`);
    if (!['open', 'disbursed'].includes(loan.status)) throw err(400, 'This loan is no longer accepting funding');
    if (loan.min_credit_score != null) {
      const p = db.prepare('SELECT cibil_score FROM profiles WHERE user_id = ?').get(loan.borrower_id);
      if (!p?.cibil_score || p.cibil_score < loan.min_credit_score)
        throw err(400, 'Borrower does not meet the minimum credit score for this loan');
    }
    const remaining = loan.amount_requested - loan.amount_funded;
    if (remaining <= 0) throw err(400, 'This loan is already fully funded');
    if (amount > remaining) throw err(400, `You can fund at most ${formatMoney(remaining, loan.currency)} (remaining gap)`);

    escrow.hold(loan, lenderId, amount);

    // Update loan funding totals
    const funded = loan.amount_funded + amount;
    const full = funded >= loan.amount_requested;
    db.prepare(`UPDATE loans SET amount_funded = ?, status = ?, funded_at = CASE WHEN ? THEN datetime('now') ELSE funded_at END WHERE id = ?`)
      .run(funded, full ? 'funded' : loan.status, full ? 1 : 0, loanId);

    return getLoan(loanId);
  });
}

/** Fund several loans at once. If any one fails, none of them are funded. */
export function fundMany(lenderId, items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 100) throw err(400, 'Choose between 1 and 100 loans');
  if (new Set(items.map((i) => i?.loanId)).size !== items.length) throw err(400, 'Each loan can be chosen only once');
  return tx(() => items.map((i) => {
    if (!Number.isSafeInteger(i?.loanId)) throw err(400, 'Invalid loan');
    try { return fundLoan(i.loanId, lenderId, i.amount); }
    catch (e) { throw err(e.status || 500, `Loan #${i.loanId}: ${e.message}. No loans were funded`); }
  }));
}

/* ------------------------------------------------------------------ */
/* Portfolio                                                           */
/* ------------------------------------------------------------------ */

export function lenderPortfolio(lenderId) {
  const commitments = db.prepare(`
    SELECT c.*, l.title, l.status AS loan_status, l.annual_rate_bps, l.term_months, u.name AS borrower_name,
      COALESCE((SELECT SUM(g.amount) FROM ledger g WHERE g.user_id = c.lender_id AND g.loan_id = c.loan_id AND g.type = 'principal_repaid'), 0) AS loan_repaid
    FROM commitments c JOIN loans l ON l.id = c.loan_id JOIN users u ON u.id = l.borrower_id
    WHERE c.lender_id = ? ORDER BY c.id DESC`).all(lenderId);
  const { received } = db.prepare(`SELECT COALESCE(SUM(amount), 0) AS received FROM ledger
    WHERE user_id = ? AND type = 'principal_repaid' AND created_at >= date('now', 'start of month')`).get(lenderId);
  return { commitments, receivedThisMonth: received };
}

export const borrowerPortfolio = (borrowerId) => ({
  loans: listLoans({ borrowerId }).map((l) => ({
    ...l, amount_repaid: db.prepare('SELECT COALESCE(SUM(amount), 0) AS n FROM payments WHERE loan_id = ?').get(l.id).n,
  })),
});

/* ------------------------------------------------------------------ */
/* Disbursement — borrower pulls whatever is currently available       */
/* ------------------------------------------------------------------ */

export function disburse(loanId, borrowerId, amount, destination) {
  return tx(() => {
    const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
    if (!loan) throw err(404, 'Loan not found');
    if (loan.borrower_id !== borrowerId) throw err(403, 'Only the borrower can request disbursement');
    if (!['open', 'funded', 'disbursed'].includes(loan.status))
      throw err(400, 'Loan is not in a disbursable state');

    // Available = money currently held in escrow and not yet released
    const available = escrow.heldFor(loanId);
    if (available <= 0) throw err(400, 'No funds are available yet. Wait for lenders to fund this loan');

    let amt = amount;
    if (amt == null) amt = available; // default: take everything available
    if (!Number.isSafeInteger(amt) || amt <= 0) throw err(400, 'Invalid amount');
    if (amt > available) throw err(400, `Only ${formatMoney(available, loan.currency)} is available for disbursement right now`);
    if (!destination || !destination.trim()) throw err(400, 'Disbursement destination (bank account / UPI) is required');

    escrow.release(loan, amt);

    // Record disbursement (money is paid out to borrower's bank/UPI, not their Crebit wallet)
    db.prepare('INSERT INTO disbursements (loan_id, amount, destination) VALUES (?,?,?)').run(loanId, amt, destination.trim());
    const disbursed = loan.amount_disbursed + amt;
    // Once any money has been released the loan is 'disbursed'. It can still receive more funding
    // until fully funded, and the borrower can disburse again as new funds become available.
    db.prepare(`UPDATE loans SET amount_disbursed = ?, status = 'disbursed', disbursed_at = COALESCE(disbursed_at, datetime('now')) WHERE id = ?`)
      .run(disbursed, loanId);

    return getLoan(loanId);
  });
}

/* ------------------------------------------------------------------ */
/* Settlement — borrower pays principal back (wallet or bank transfer) */
/* ------------------------------------------------------------------ */

export function settleLoan(loanId, borrowerId, amount) {
  return tx(() => {
    const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId);
    if (!loan) throw err(404, 'Loan not found');
    if (loan.borrower_id !== borrowerId) throw err(403, 'Only the borrower can settle this loan');
    if (!['disbursed','funded'].includes(loan.status) || loan.amount_disbursed === 0) throw err(400, 'Loan is not disbursed yet');

    // Outstanding principal = released by lenders minus principal already settled
    const outstanding = db.prepare(`
      SELECT COALESCE(SUM(c.amount_released), 0) - COALESCE((SELECT SUM(amount) FROM payments WHERE loan_id = ? AND kind = 'settlement'), 0) AS due
      FROM commitments c WHERE c.loan_id = ?
    `).get(loanId, loanId).due;
    if (outstanding <= 0) throw err(400, 'Nothing outstanding');
    const amt = amount == null ? outstanding : amount;
    if (!Number.isSafeInteger(amt) || amt <= 0) throw err(400, 'Invalid amount');
    if (amt > outstanding) throw err(400, 'Amount exceeds outstanding principal');

    {
      moveMoney({ userId: borrowerId, loanId, type: 'settlement_payment', amount: -amt, note: 'Principal repayment loan #' + loanId });
    }
    db.prepare("INSERT INTO payments (loan_id, borrower_id, amount, kind) VALUES (?,?,?,'settlement')").run(loanId, borrowerId, amt);

    // Allocate by remaining principal, using integer largest remainders for odd paise or cents.
    const balances = db.prepare(`SELECT lender_id, SUM(amount_released) - COALESCE((
      SELECT SUM(amount) FROM ledger WHERE user_id = c.lender_id AND loan_id = c.loan_id
      AND type = 'principal_repaid'),0) AS due FROM commitments c WHERE loan_id = ?
      GROUP BY lender_id HAVING due > 0 ORDER BY lender_id`).all(loanId);
    const shares = balances.map(l => {
      const product = BigInt(amt) * BigInt(l.due);
      return {id:l.lender_id, amount:Number(product / BigInt(outstanding)), remainder:Number(product % BigInt(outstanding))};
    }).sort((a,b) => b.remainder - a.remainder || a.id - b.id);
    let extra = amt - shares.reduce((sum,l) => sum+l.amount,0);
    for (const l of shares) {
      const share = l.amount + (extra-- > 0 ? 1 : 0);
      if (share) moveMoney({userId:l.id,loanId,type:'principal_repaid',amount:share,note:'Principal returned, loan #' + loanId});
    }

    if (amt >= outstanding && loan.amount_funded === loan.amount_disbursed) {
      db.prepare("UPDATE loans SET status = 'closed', closed_at = datetime('now') WHERE id = ?").run(loanId);
    }
    return getLoan(loanId);
  });
}

/* ------------------------------------------------------------------ */
/* Borrower profile                                                    */
/* ------------------------------------------------------------------ */

export function upsertProfile(userId, input) {
  const market = marketFor(userId);
  const scoreName = market.country === 'IN' ? 'CIBIL score' : 'credit score';
  const f = {
    country: market.name,
    full_name: input.fullName, dob: input.dob ?? null, pan: input.pan ?? null,
    cibil_score: input.cibilScore ?? null, monthly_income: input.monthlyIncome ?? null,
    employment_type: input.employmentType ?? null, employer: input.employer ?? null,
    address_line: input.addressLine, city: input.city, state: input.state,
    pincode: input.pincode, existing_emi: input.existingEmi ?? 0,
  };
  if (!Number.isInteger(f.cibil_score) || f.cibil_score < 300 || f.cibil_score > market.maxScore || !Number.isSafeInteger(f.monthly_income) || f.monthly_income < 0) throw err(400, `Enter a valid self-reported ${scoreName} (300–${market.maxScore}) and monthly income`);
  if (!f.full_name || !f.address_line || !f.city || !f.state || !f.pincode) throw err(400, 'Missing required address fields');
  db.prepare(`
    INSERT INTO profiles (user_id, full_name, dob, pan, cibil_score, monthly_income, employment_type, employer, address_line, city, state, pincode, country, existing_emi, updated_at)
    VALUES (@user_id,@full_name,@dob,@pan,@cibil_score,@monthly_income,@employment_type,@employer,@address_line,@city,@state,@pincode,@country,@existing_emi, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      full_name=excluded.full_name, dob=excluded.dob, pan=excluded.pan, cibil_score=excluded.cibil_score,
      monthly_income=excluded.monthly_income, employment_type=excluded.employment_type, employer=excluded.employer,
      address_line=excluded.address_line, city=excluded.city, state=excluded.state, pincode=excluded.pincode, country=excluded.country,
      existing_emi=excluded.existing_emi, updated_at=datetime('now')
  `).run({ user_id: userId, ...f });
  return db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(userId);
}
