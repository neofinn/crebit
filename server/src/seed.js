import bcrypt from 'bcryptjs';
import { db } from './db.js';
import * as svc from './service.js';
import { placeOrder } from './exchange.js';
import { TRADERS, ORDERS } from './seed-market.js';

const pass = bcrypt.hashSync('password123', 10);
const mk = (email, name, role, country = 'IN') => {
  const ex = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (ex) return ex.id;
  return db.prepare('INSERT INTO users (email, name, password_hash, role, country) VALUES (?,?,?,?,?)').run(email, name, pass, role, country).lastInsertRowid;
};

if (process.env.SEED_FORCE !== '1' && db.prepare('SELECT COUNT(*) c FROM loans').get().c > 0) {
  console.log('Database already seeded. Set SEED_FORCE=1 to add demo data anyway.');
  process.exit(0);
}

const asha = mk('asha@crebit.test', 'Asha Rao', 'borrower');
const rohit = mk('rohit@crebit.test', 'Rohit Mehta', 'borrower');
const meera = mk('meera@crebit.test', 'Meera Iyer', 'lender');
const vikram = mk('vikram@crebit.test', 'Vikram Shah', 'lender');

svc.upsertProfile(asha, { fullName: 'Asha Rao', pan: 'ABCDE1234F', cibilScore: 780, monthlyIncome: 9_000_000, employmentType: 'salaried', employer: 'Infosys', addressLine: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001', existingEmi: 1_200_000 });
svc.upsertProfile(rohit, { fullName: 'Rohit Mehta', pan: 'FGHIJ5678K', cibilScore: 710, monthlyIncome: 6_500_000, employmentType: 'self_employed', employer: 'Mehta Traders', addressLine: '48 Linking Road', city: 'Mumbai', state: 'Maharashtra', pincode: '400050' });

for (const l of [meera, vikram]) if (db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(l).wallet_balance < 10000000) svc.deposit(l, 100_000_000, "Demo wallet top-up");

// 1. Partly funded request — open, waiting for more lenders
const l1 = svc.createLoan(asha, { title: 'Shop expansion', purpose: 'Extending our garment shop in Pune by 400 sq ft. Stock and fit-out.', amountRequested: 50_000_000, annualRateBps: 1400, termMonths: 24, paymentFrequency: 'monthly' });
svc.fundLoan(l1.id, meera, 20_000_000);
svc.fundLoan(l1.id, vikram, 10_000_000);

// 2. Fully funded but borrower hasn't drawn yet — deciding when to take it
const l2 = svc.createLoan(rohit, { title: 'Delivery van', purpose: 'A second delivery van for our wholesale business.', amountRequested: 30_000_000, annualRateBps: 1650, termMonths: 18, paymentFrequency: 'monthly', minCreditScore: 700 });
svc.fundLoan(l2.id, meera, 15_000_000);
svc.fundLoan(l2.id, vikram, 15_000_000);

// 3. Partly drawn: borrower took 60% of what's held
const l3 = svc.createLoan(asha, { title: 'Working capital for festival season', purpose: 'Inventory for Diwali season.', amountRequested: 40_000_000, annualRateBps: 1200, termMonths: 12, paymentFrequency: 'quarterly' });
svc.fundLoan(l3.id, meera, 25_000_000);
svc.fundLoan(l3.id, vikram, 15_000_000);
svc.disburse(l3.id, asha, 24_000_000, 'HDFC ****1234');

// 4. Fully drawn, part repaid
const l4 = svc.createLoan(rohit, { title: 'Equipment upgrade', purpose: 'New packaging machine.', amountRequested: 10_000_000, annualRateBps: 1500, termMonths: 12, paymentFrequency: 'bullet' });
svc.fundLoan(l4.id, meera, 10_000_000);
svc.disburse(l4.id, rohit, null, 'SBI ****9087');
svc.deposit(rohit, 3_000_000, 'Repayment funds');
svc.settleLoan(l4.id, rohit, 3_000_000, true);

// 5. Closed loan
const l5 = svc.createLoan(asha, { title: 'Laptop for work', purpose: '', amountRequested: 8_000_000, annualRateBps: 1100, termMonths: 6, paymentFrequency: 'monthly' });
svc.fundLoan(l5.id, vikram, 8_000_000);
svc.disburse(l5.id, asha, null, 'HDFC ****1234');
svc.deposit(asha, 8_000_000, 'Repayment funds');
svc.settleLoan(l5.id, asha, null, true);

// United States: amounts in cents
const sam = mk('sam@crebit.test', 'Sam Carter', 'borrower', 'US');
const grace = mk('grace@crebit.test', 'Grace Lee', 'lender', 'US');
svc.upsertProfile(sam, { fullName: 'Sam Carter', cibilScore: 735, monthlyIncome: 620_000, employmentType: 'business', employer: 'Carter Coffee', addressLine: '100 Example Street', city: 'Austin', state: 'Texas', pincode: '78701' });
if (db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(grace).wallet_balance < 1_000_000) svc.deposit(grace, 5_000_000, 'Demo wallet top-up');
const l6 = svc.createLoan(sam, { title: 'Coffee roaster', purpose: 'A larger roaster for our cafe.', amountRequested: 1_200_000, annualRateBps: 1100, termMonths: 24, paymentFrequency: 'monthly' });
svc.fundLoan(l6.id, grace, 500_000);
svc.disburse(l6.id, sam, 200_000, 'Demo account');

// More open requests, so lending across several loans can be tried
const openRequests = [
  ['anita@crebit.test', 'Anita Das', 'IN', 742, 'Kolkata', 'West Bengal', '700001', 'Tailoring machines', 10_000_000, 1250, 12, 'quarterly', 7_500_000],
  ['imran@crebit.test', 'Imran Sheikh', 'IN', 764, 'Hyderabad', 'Telangana', '500001', 'Bakery oven', 15_000_000, 1575, 6, 'monthly', 9_000_000],
  ['kavya@crebit.test', 'Kavya Nair', 'IN', 801, 'Kochi', 'Kerala', '682001', 'Course fees', 8_000_000, 1100, 9, 'bullet', 2_000_000],
  ['dev@crebit.test', 'Dev Patel', 'IN', 718, 'Surat', 'Gujarat', '395003', 'Solar panels', 20_000_000, 1725, 18, 'monthly', 0],
  ['maria@crebit.test', 'Maria Lopez', 'US', 702, 'Denver', 'Colorado', '80202', 'Food truck repair', 450_000, 1325, 12, 'monthly', 0],
  ['ben@crebit.test', 'Ben Wright', 'US', 768, 'Portland', 'Oregon', '97201', 'Workshop tools', 300_000, 950, 6, 'quarterly', 0],
];
for (const [email, name, country, cibilScore, city, state, pincode, title, amountRequested, annualRateBps, termMonths, paymentFrequency, funded] of openRequests) {
  const id = mk(email, name, 'borrower', country);
  svc.upsertProfile(id, { fullName: name, cibilScore, monthlyIncome: country === 'IN' ? 5_500_000 : 480_000, employmentType: 'self_employed', addressLine: '1 Example Street', city, state, pincode });
  const loan = svc.createLoan(id, { title, amountRequested, annualRateBps, termMonths, paymentFrequency });
  if (funded) svc.fundLoan(loan.id, vikram, funded);
}

// The exchange: a few trades already made, and orders waiting on both sides
const traders = {};
for (const [name, role, country, cibilScore, wallet] of TRADERS) {
  const first = name.split(' ')[0], id = traders[first] = mk(`${first.toLowerCase()}@crebit.test`, name, role, country);
  if (role === 'lender') svc.deposit(id, wallet, 'Demo wallet top-up');
  else svc.upsertProfile(id, { fullName: name, cibilScore, monthlyIncome: country === 'IN' ? 6_000_000 : 520_000, employmentType: 'self_employed', addressLine: '1 Example Street', city: country === 'IN' ? 'Jaipur' : 'Columbus', state: country === 'IN' ? 'Rajasthan' : 'Ohio', pincode: country === 'IN' ? '302001' : '43004' });
}
for (const [who, termMonths, amount, rate, minScore] of ORDERS) placeOrder(traders[who], { termMonths, amount: amount * 100, rateBps: rate * 100, minScore });

console.log('Seeded. Demo accounts (password: password123):');
console.log('  borrowers: asha@crebit.test, rohit@crebit.test (India), sam@crebit.test (US)');
console.log('  lenders:   meera@crebit.test, vikram@crebit.test (India), grace@crebit.test (US)');
