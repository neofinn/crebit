import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

// Start from a database made before markets and the escrow book existed.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crebit-escrow-'));
process.env.CREBIT_DB = path.join(dir, 'old.db');
const old = new Database(process.env.CREBIT_DB);
old.exec(`
  CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE COLLATE NOCASE, phone TEXT, name TEXT NOT NULL,
    password_hash TEXT NOT NULL, role TEXT NOT NULL, wallet_balance INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
  CREATE TABLE loans (id INTEGER PRIMARY KEY AUTOINCREMENT, borrower_id INTEGER NOT NULL, title TEXT NOT NULL, purpose TEXT, amount_requested INTEGER NOT NULL,
    amount_funded INTEGER NOT NULL DEFAULT 0, amount_disbursed INTEGER NOT NULL DEFAULT 0, annual_rate_bps INTEGER NOT NULL, term_months INTEGER NOT NULL,
    payment_frequency TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', min_credit_score INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')),
    funded_at TEXT, disbursed_at TEXT, closed_at TEXT);
  CREATE TABLE commitments (id INTEGER PRIMARY KEY AUTOINCREMENT, loan_id INTEGER NOT NULL, lender_id INTEGER NOT NULL, amount INTEGER NOT NULL,
    amount_released INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'held', created_at TEXT NOT NULL DEFAULT (datetime('now')));
  INSERT INTO users (email,name,password_hash,role) VALUES ('old-b@x.test','B','x','borrower'),('old-l@x.test','L','x','lender');
  INSERT INTO loans (borrower_id,title,amount_requested,amount_funded,amount_disbursed,annual_rate_bps,term_months,payment_frequency,status)
    VALUES (1,'Old',1000,600,200,1000,12,'monthly','disbursed'),(1,'Gone',1000,0,0,1000,12,'monthly','cancelled');
  INSERT INTO commitments (loan_id,lender_id,amount,amount_released,status) VALUES (1,2,600,200,'held'),(2,2,300,0,'refunded');
`);
old.close();

const { db } = await import('../src/db.js');
const svc = await import('../src/service.js');
const escrow = await import('../src/escrow.js');
const { verify } = await import('../src/audit.js');

const user = (email, role, country) => Number(db.prepare("INSERT INTO users (email,name,password_hash,role,country) VALUES (?,?,'x',?,?)").run(email, email, role, country).lastInsertRowid);
const profile = { fullName: 'Test', cibilScore: 700, monthlyIncome: 1000, addressLine: '1 Example St', city: 'Austin', state: 'TX', pincode: '78701' };
const request = { title: 'Loan', amountRequested: 10_000, annualRateBps: 1000, termMonths: 12, paymentFrequency: 'monthly' };

test('an older database gets matching opening escrow entries', () => {
  assert.deepEqual(escrow.summary('INR'), { currency: 'INR', simulated: true, held: 400, received: 900, released: 200, refunded: 300, reconciled: true });
  assert.equal(svc.getLoan(1).currency, 'INR');
});

test('US escrow holds, releases oldest first and refunds without touching rupees', () => {
  const inr = escrow.summary('INR');
  const sam = user('sam@x.test', 'borrower', 'US'), a = user('a@x.test', 'lender', 'US'), b = user('b@x.test', 'lender', 'US');
  svc.upsertProfile(sam, profile);
  svc.deposit(a, 10_000); svc.deposit(b, 10_000);
  const loan = svc.createLoan(sam, request);
  assert.equal(loan.currency, 'USD');
  svc.fundLoan(loan.id, a, 4_000); svc.fundLoan(loan.id, b, 3_000);
  assert.equal(escrow.heldFor(loan.id), 7_000);
  assert.throws(() => svc.disburse(loan.id, sam, 7_001, 'Demo'), /\$70\.00/);
  const after = svc.disburse(loan.id, sam, 5_000, 'Demo');
  assert.deepEqual(after.commitments.sort((x, y) => x.id - y.id).map((c) => c.amount_released), [4_000, 1_000]);

  const second = svc.createLoan(sam, request);
  svc.fundLoan(second.id, b, 2_000);
  svc.cancelLoan(second.id, sam);
  assert.equal(db.prepare('SELECT wallet_balance AS w FROM users WHERE id = ?').get(b).w, 7_000);
  assert.deepEqual(escrow.summary('USD'), { currency: 'USD', simulated: true, held: 2_000, received: 9_000, released: 5_000, refunded: 2_000, reconciled: true });
  assert.deepEqual(escrow.summary('INR'), inr);
});

test('lenders cannot fund across currencies, and a rejected fund moves nothing', () => {
  const indian = user('in@x.test', 'lender', 'IN');
  svc.deposit(indian, 10_000);
  const usLoan = svc.listLoans({ currency: 'USD', status: 'open' })[0];
  const before = escrow.summary('USD');
  assert.throws(() => svc.fundLoan(usLoan.id, indian, 1_000), /own currency/);
  assert.deepEqual(escrow.summary('USD'), before);
  assert.equal(db.prepare('SELECT wallet_balance AS w FROM users WHERE id = ?').get(indian).w, 10_000);
  assert.ok(svc.listLoans({ currency: 'INR' }).every((l) => l.currency === 'INR'));
  assert.throws(() => svc.listLoans({ currency: 'EUR' }), /Unknown currency/);
});

test('credit score limits follow the market', () => {
  const us = user('us2@x.test', 'borrower', 'US'), india = user('in2@x.test', 'borrower', 'IN');
  assert.throws(() => svc.upsertProfile(us, { ...profile, cibilScore: 880 }), /300–850/);
  assert.equal(svc.upsertProfile(india, { ...profile, cibilScore: 880 }).country, 'India');
});

test('escrow entries are append-only and a mismatch is reported', () => {
  assert.throws(() => db.exec('DELETE FROM escrow_entries'), /Append-only/);
  assert.throws(() => db.exec('UPDATE escrow_entries SET amount = 1'), /Append-only/);
  verify(db);
  db.exec('UPDATE commitments SET amount = amount + 1 WHERE id = 1');
  assert.equal(escrow.summary('INR').reconciled, false);
  assert.equal(escrow.summary('USD').reconciled, true);
  db.close(); fs.rmSync(dir, { recursive: true, force: true });
});
