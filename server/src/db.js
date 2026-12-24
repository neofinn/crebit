import { installAudit } from './audit.js';
import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.CREBIT_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = process.env.CREBIT_DB || path.join(DATA_DIR, 'crebit.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// All money is stored in integer minor units (paise or cents). Never use floats for money.
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('borrower','lender')),
  wallet_balance INTEGER NOT NULL DEFAULT 0 CHECK (wallet_balance >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Borrower credit profile (the "credit passport")
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  dob TEXT,
  pan TEXT,
  cibil_score INTEGER CHECK (cibil_score IS NULL OR (cibil_score BETWEEN 300 AND 900)),
  monthly_income INTEGER CHECK (monthly_income IS NULL OR monthly_income >= 0),
  employment_type TEXT,
  employer TEXT,
  address_line TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'India',
  existing_emi INTEGER NOT NULL DEFAULT 0,
  kyc_status TEXT NOT NULL DEFAULT 'pending' CHECK (kyc_status IN ('pending','verified','rejected')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  borrower_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  purpose TEXT,
  amount_requested INTEGER NOT NULL CHECK (amount_requested > 0),
  amount_funded INTEGER NOT NULL DEFAULT 0 CHECK (amount_funded >= 0),
  amount_disbursed INTEGER NOT NULL DEFAULT 0 CHECK (amount_disbursed >= 0),
  annual_rate_bps INTEGER NOT NULL CHECK (annual_rate_bps BETWEEN 0 AND 6000),
  term_months INTEGER NOT NULL CHECK (term_months BETWEEN 1 AND 360),
  payment_frequency TEXT NOT NULL CHECK (payment_frequency IN ('monthly','quarterly','bullet')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','funded','disbursed','closed','cancelled','defaulted')),
  min_credit_score INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  funded_at TEXT,
  disbursed_at TEXT,
  closed_at TEXT
);

-- Each lender's commitment. Money leaves the lender's wallet immediately and is held by the exchange.
CREATE TABLE IF NOT EXISTS commitments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id INTEGER NOT NULL REFERENCES loans(id),
  lender_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  amount_released INTEGER NOT NULL DEFAULT 0 CHECK (amount_released >= 0),
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','released','refunded')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Append-only ledger. Every paise movement is a row.
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  loan_id INTEGER REFERENCES loans(id),
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  balance_after INTEGER,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS disbursements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id INTEGER NOT NULL REFERENCES loans(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  destination TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Borrower -> exchange transfers that settle lenders' held money
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id INTEGER NOT NULL REFERENCES loans(id),
  borrower_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  kind TEXT NOT NULL CHECK (kind IN ('settlement','repayment')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id INTEGER NOT NULL REFERENCES loans(id),
  sender_id INTEGER NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Exchange orders. An open lend order reserves its remaining amount in the lender's wallet.
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  side TEXT NOT NULL CHECK (side IN ('lend','borrow')),
  currency TEXT NOT NULL CHECK (currency IN ('INR','USD')),
  term_months INTEGER NOT NULL,
  rate_bps INTEGER NOT NULL CHECK (rate_bps BETWEEN 1 AND 6000),
  amount INTEGER NOT NULL CHECK (amount > 0),
  remaining INTEGER NOT NULL CHECK (remaining BETWEEN 0 AND amount),
  min_score INTEGER,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','filled','cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Each trade creates one loan between one lender and one borrower.
CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lend_order_id INTEGER NOT NULL REFERENCES orders(id),
  borrow_order_id INTEGER NOT NULL REFERENCES orders(id),
  loan_id INTEGER NOT NULL UNIQUE REFERENCES loans(id),
  currency TEXT NOT NULL,
  term_months INTEGER NOT NULL,
  rate_bps INTEGER NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_market ON orders(currency, term_months, status);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, status);
CREATE INDEX IF NOT EXISTS idx_trades_market ON trades(currency, term_months);
CREATE INDEX IF NOT EXISTS idx_commitments_loan ON commitments(loan_id);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger(user_id);
`);

// Accounts and loans created before the US market existed are Indian.
const addColumn = (table, column, definition) => {
  if (!db.pragma(`table_info(${table})`).some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
};
addColumn('users', 'country', "TEXT NOT NULL DEFAULT 'IN' CHECK (country IN ('IN','US'))");
addColumn('loans', 'currency', "TEXT NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR','USD'))");

installAudit(db);

export function tx(fn) {
  return db.transaction(fn)();
}

/** Wallet money promised to open lend orders. It can't be withdrawn or lent elsewhere. */
export const reservedFor = (userId) =>
  db.prepare("SELECT COALESCE(SUM(remaining), 0) AS n FROM orders WHERE user_id = ? AND side = 'lend' AND status = 'open'").get(userId).n;

/** Add (positive) or subtract (negative) money from a user's wallet and write a ledger row. */
export function moveMoney({ userId, loanId = null, type, amount, note = '' }) {
  const u = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(userId);
  if (!u) throw new Error('User not found');
  const next = u.wallet_balance + amount;
  if (!Number.isSafeInteger(next)) throw Object.assign(new Error('Amount exceeds demo limit'), { status: 400 });
  if (next < 0) throw Object.assign(new Error('Insufficient wallet balance'), { status: 400 });
  if (amount < 0 && next < reservedFor(userId)) throw Object.assign(new Error('Some of that money is on offer in the market. Cancel an order to free it'), { status: 400 });
  db.prepare('UPDATE users SET wallet_balance = ? WHERE id = ?').run(next, userId);
  db.prepare(
    'INSERT INTO ledger (user_id, loan_id, type, amount, balance_after, note) VALUES (?,?,?,?,?,?)'
  ).run(userId, loanId, type, amount, next, note);
  return next;
}

/** EMI / payment schedule preview for a loan (reducing balance for monthly/quarterly, single bullet for bullet). */
export function buildSchedule({ principal, annualRateBps, termMonths, paymentFrequency }) {
  if (principal <= 0) return [];
  const r = annualRateBps / 10000 / 12; // monthly rate
  if (paymentFrequency === 'bullet') {
    const months = termMonths;
    const interest = Math.round(principal * (annualRateBps / 10000) * (months / 12));
    return [{ n: 1, dueMonth: months, amount: principal + interest, principal, interest }];
  }
  const periodMonths = paymentFrequency === 'quarterly' ? 3 : 1;
  const n = Math.max(1, Math.ceil(termMonths / periodMonths));
  const pr = r * periodMonths;
  const payment = pr === 0 ? Math.ceil(principal / n) : Math.round((principal * pr) / (1 - Math.pow(1 + pr, -n)));
  let bal = principal;
  const out = [];
  for (let i = 1; i <= n; i++) {
    const dueMonth = Math.min(i * periodMonths, termMonths);
    const interest = Math.round(bal * r * (dueMonth - (i-1)*periodMonths));
    let principalPart = payment - interest;
    if (i === n || principalPart > bal) principalPart = bal;
    bal -= principalPart;
    out.push({ n: i, dueMonth, amount: principalPart + interest, principal: principalPart, interest });
  }
  return out;
}
