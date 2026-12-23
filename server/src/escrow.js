import { db, moveMoney } from './db.js';

// Simulated escrow, with Crebit acting as the bank. All loan code goes through hold, release and
// refund, so a real escrow partner can replace this file without changing the loan rules.
// Call these inside a transaction: wallet, commitment and escrow rows must change together.

db.transaction(() => {
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'escrow_entries'").get()) return;
  db.exec(`
    CREATE TABLE escrow_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      commitment_id INTEGER NOT NULL REFERENCES commitments(id),
      loan_id INTEGER NOT NULL REFERENCES loans(id),
      currency TEXT NOT NULL CHECK (currency IN ('INR','USD')),
      kind TEXT NOT NULL CHECK (kind IN ('hold','release','refund')),
      amount INTEGER NOT NULL CHECK (CASE kind WHEN 'hold' THEN amount > 0 ELSE amount < 0 END),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_escrow_loan ON escrow_entries(loan_id);
    CREATE TRIGGER escrow_no_update BEFORE UPDATE ON escrow_entries BEGIN SELECT RAISE(ABORT,'Append-only escrow'); END;
    CREATE TRIGGER escrow_no_delete BEFORE DELETE ON escrow_entries BEGIN SELECT RAISE(ABORT,'Append-only escrow'); END;
    -- Opening entries for databases created before the escrow book existed.
    INSERT INTO escrow_entries (commitment_id, loan_id, currency, kind, amount, created_at)
      SELECT c.id, c.loan_id, l.currency, 'hold', c.amount, c.created_at FROM commitments c JOIN loans l ON l.id = c.loan_id ORDER BY c.id;
    INSERT INTO escrow_entries (commitment_id, loan_id, currency, kind, amount)
      SELECT c.id, c.loan_id, l.currency, 'release', -c.amount_released FROM commitments c JOIN loans l ON l.id = c.loan_id WHERE c.amount_released > 0 ORDER BY c.id;
    INSERT INTO escrow_entries (commitment_id, loan_id, currency, kind, amount)
      SELECT c.id, c.loan_id, l.currency, 'refund', c.amount_released - c.amount FROM commitments c JOIN loans l ON l.id = c.loan_id WHERE c.status = 'refunded' AND c.amount > c.amount_released ORDER BY c.id;
  `);
}).immediate();

const record = (commitmentId, loan, kind, amount) =>
  db.prepare('INSERT INTO escrow_entries (commitment_id, loan_id, currency, kind, amount) VALUES (?,?,?,?,?)')
    .run(commitmentId, loan.id, loan.currency, kind, amount);

const heldCommitments = (loanId) =>
  db.prepare("SELECT * FROM commitments WHERE loan_id = ? AND status = 'held' ORDER BY created_at, id").all(loanId);

/** Money held for a loan and not yet released to the borrower. */
export const heldFor = (loanId) =>
  db.prepare('SELECT COALESCE(SUM(amount), 0) AS held FROM escrow_entries WHERE loan_id = ?').get(loanId).held;

/** Lender wallet -> escrow. */
export function hold(loan, lenderId, amount) {
  moveMoney({ userId: lenderId, loanId: loan.id, type: 'escrow_hold', amount: -amount, note: 'Committed to loan #' + loan.id });
  const id = db.prepare('INSERT INTO commitments (loan_id, lender_id, amount) VALUES (?,?,?)').run(loan.id, lenderId, amount).lastInsertRowid;
  record(id, loan, 'hold', amount);
}

/** Escrow -> borrower, oldest commitment first. The lender is now owed this principal. */
export function release(loan, amount) {
  if (amount > heldFor(loan.id)) throw new Error('Escrow release exceeds the amount held');
  let left = amount;
  for (const c of heldCommitments(loan.id)) {
    if (left <= 0) break;
    const take = Math.min(left, c.amount - c.amount_released);
    if (take <= 0) continue;
    const released = c.amount_released + take;
    db.prepare('UPDATE commitments SET amount_released = ?, status = ? WHERE id = ?')
      .run(released, released >= c.amount ? 'released' : 'held', c.id);
    db.prepare('INSERT INTO ledger (user_id, loan_id, type, amount, balance_after, note) VALUES (?,?,?,?,NULL,?)')
      .run(c.lender_id, loan.id, 'principal_outstanding', take, 'Released to borrower on loan #' + loan.id);
    record(c.id, loan, 'release', -take);
    left -= take;
  }
  if (left !== 0) throw new Error('Escrow does not match lender commitments');
}

/** Escrow -> lender wallets, for everything still held on a loan. */
export function refund(loan) {
  for (const c of heldCommitments(loan.id)) {
    const amount = c.amount - c.amount_released;
    db.prepare("UPDATE commitments SET status = 'refunded' WHERE id = ?").run(c.id);
    moveMoney({ userId: c.lender_id, loanId: loan.id, type: 'escrow_refund', amount, note: 'Loan cancelled, held funds returned' });
    record(c.id, loan, 'refund', -amount);
  }
}

/** Bank-wide totals for one currency, checked against every lender commitment. */
export function summary(currency) {
  const t = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS held,
      COALESCE(SUM(CASE WHEN kind = 'hold' THEN amount END), 0) AS received,
      COALESCE(-SUM(CASE WHEN kind = 'release' THEN amount END), 0) AS released,
      COALESCE(-SUM(CASE WHEN kind = 'refund' THEN amount END), 0) AS refunded
    FROM escrow_entries WHERE currency = ?`).get(currency);
  const mismatched = db.prepare(`
    SELECT COUNT(*) AS n FROM commitments c JOIN loans l ON l.id = c.loan_id
    WHERE l.currency = ? AND (CASE c.status WHEN 'held' THEN c.amount - c.amount_released ELSE 0 END)
      <> COALESCE((SELECT SUM(e.amount) FROM escrow_entries e WHERE e.commitment_id = c.id AND e.currency = l.currency), 0)`).get(currency).n;
  return { currency, simulated: true, ...t, reconciled: mismatched === 0 };
}
