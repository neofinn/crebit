import { bankRouter, sandboxClient } from './bank.js';
import {verify} from './audit.js';
import { randomBytes } from 'node:crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, reservedFor } from './db.js';
import * as svc from './service.js';
import * as escrow from './escrow.js';
import * as exchange from './exchange.js';
import { marketOf } from './markets.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SECRET = process.env.JWT_SECRET || randomBytes(32);
const PORT = Number(process.env.PORT || 4000);

export const app = express();
app.use(express.json({ limit: '200kb' }));

const wrap = (fn) => (req, res) => {
  try { res.json(fn(req, res) || {}); }
  catch (e) { res.status(e.status || 500).json({ error: e.message || 'Server error' }); }
};

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  try { req.user = jwt.verify(token, SECRET); next(); }
  catch { res.status(401).json({ error: 'Invalid or expired session' }); }
}
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, walletBalance: u.wallet_balance, onOffer: reservedFor(u.id), available: u.wallet_balance - reservedFor(u.id), country: u.country, currency: marketOf(u.country).currency });

/* ---------------- Auth ---------------- */
app.post('/api/auth/register', wrap((req) => {
  const { email, password, name, role, phone, country = 'IN' } = req.body || {};
  if (!email || !password || !name || !role) throw Object.assign(new Error('email, password, name and role are required'), { status: 400 });
  if (!['borrower', 'lender'].includes(role)) throw Object.assign(new Error('role must be borrower or lender'), { status: 400 });
  if (!['IN', 'US'].includes(country)) throw Object.assign(new Error('country must be IN or US'), { status: 400 });
  if (password.length < 8) throw Object.assign(new Error('Password must be at least 8 characters'), { status: 400 });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw Object.assign(new Error('Email already registered'), { status: 409 });
  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare('INSERT INTO users (email, phone, name, password_hash, role, country) VALUES (?,?,?,?,?,?)').run(email, phone ?? null, name, hash, role, country);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  const token = jwt.sign({ id: user.id, role: user.role }, SECRET, { expiresIn: '30d' });
  return { token, user: publicUser(user) };
}));

app.post('/api/auth/login', wrap((req) => {
  const { email, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email || '');
  if (!user || !bcrypt.compareSync(password || '', user.password_hash))
    throw Object.assign(new Error('Invalid email or password'), { status: 401 });
  const token = jwt.sign({ id: user.id, role: user.role }, SECRET, { expiresIn: '30d' });
  return { token, user: publicUser(user) };
}));

app.get('/api/me', auth, wrap((req) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user.id) || null;
  return { user: publicUser(u), profile };
}));

app.use('/api/bank',auth,bankRouter(db,sandboxClient(), process.env.CREBIT_DATA_DIR || path.join(__dirname,'../data')));
app.get('/api/ledger/checkpoint',auth,wrap(()=>verify(db)));
/* ---------------- Escrow (simulated, Crebit is the bank) ---------------- */
app.get('/api/escrow', auth, wrap((req) => {
  const { country } = db.prepare('SELECT country FROM users WHERE id = ?').get(req.user.id);
  return escrow.summary(marketOf(country).currency);
}));

/* ---------------- Wallet ---------------- */
app.post('/api/wallet/deposit', auth, wrap((req) => svc.deposit(req.user.id, req.body?.amount, req.body?.note || 'Wallet top-up')));
app.post('/api/wallet/withdraw', auth, wrap((req) => svc.withdraw(req.user.id, req.body?.amount)));
app.get('/api/wallet/ledger', auth, wrap((req) =>
  db.prepare('SELECT * FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT 200').all(req.user.id)));

/* ---------------- Borrower profile ---------------- */
app.get('/api/profile', auth, wrap((req) => db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user.id) || null));
app.put('/api/profile', auth, wrap((req) => svc.upsertProfile(req.user.id, req.body || {})));

/* ---------------- Loans ---------------- */
app.get('/api/loans', wrap((req) => svc.listLoans({
  status: req.query.status || undefined,
  currency: req.query.currency || undefined,
  borrowerId: req.query.borrowerId ? Number(req.query.borrowerId) : undefined,
})));

app.get('/api/loans/:id', wrap((req) => svc.getLoan(Number(req.params.id))));

app.post('/api/loans', auth, wrap((req) => {
  if (req.user.role !== 'borrower') throw Object.assign(new Error('Only borrowers can post loan requests'), { status: 403 });
  return svc.createLoan(req.user.id, req.body || {});
}));

app.post('/api/loans/:id/cancel', auth, wrap((req) => svc.cancelLoan(Number(req.params.id), req.user.id)));

app.post('/api/loans/fund-many', auth, wrap((req) => {
  if (req.user.role !== 'lender') throw Object.assign(new Error('Only lenders can fund loans'), { status: 403 });
  return { loans: svc.fundMany(req.user.id, req.body?.items) };
}));

app.post('/api/loans/:id/fund', auth, wrap((req) => {
  if (req.user.role !== 'lender') throw Object.assign(new Error('Only lenders can fund loans'), { status: 403 });
  return svc.fundLoan(Number(req.params.id), req.user.id, req.body?.amount);
}));

app.post('/api/loans/:id/disburse', auth, wrap((req) =>
  svc.disburse(Number(req.params.id), req.user.id, req.body?.amount ?? null, req.body?.destination)));

app.post('/api/loans/:id/settle', auth, wrap((req) =>
  svc.settleLoan(Number(req.params.id), req.user.id, req.body?.amount ?? null)));

/* ---------------- Exchange ---------------- */
app.get('/api/market', auth, wrap((req) => exchange.market(req.user.id, Number(req.query.term))));
app.get('/api/orders', auth, wrap((req) => exchange.myOrders(req.user.id)));
app.post('/api/orders', auth, wrap((req) => exchange.placeOrder(req.user.id, req.body)));
app.post('/api/orders/quote', auth, wrap((req) => exchange.quoteOrder(req.user.id, req.body)));
app.post('/api/orders/:id/cancel', auth, wrap((req) => exchange.cancelOrder(req.user.id, Number(req.params.id))));

/* ---------------- Portfolio ---------------- */
app.get('/api/portfolio', auth, wrap((req) =>
  req.user.role === 'lender' ? svc.lenderPortfolio(req.user.id) : svc.borrowerPortfolio(req.user.id)));

/* ---------------- Serve built frontend (if present) ---------------- */
const dist = path.join(__dirname, '..', '..', 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }));

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`Crebit API listening on http://localhost:${PORT}`));
}
