// Display rules for each market. The server decides an account's market and enforces these limits.
export const MARKETS = {
  IN: { name: 'India', currency: 'INR', symbol: '₹', locale: 'en-IN', score: 'CIBIL score', scoreText: 'CIBIL score', maxScore: 900, postcode: 'PIN code', postcodeLength: 6, instalment: 'EMI', step: 50_000, quickAdd: [5_000_000, 10_000_000, 50_000_000] },
  US: { name: 'United States', currency: 'USD', symbol: '$', locale: 'en-US', score: 'Credit score', scoreText: 'credit score', maxScore: 850, postcode: 'ZIP code', postcodeLength: 10, instalment: 'payment', step: 500, quickAdd: [50_000, 100_000, 500_000] },
};
export const marketFor = (currency = 'INR') => Object.values(MARKETS).find((m) => m.currency === currency);
