// Fictional people and orders that give the demo market something to trade. Used by seed.js and the standalone demo.
export const TRADERS = [
  // name, role, country, credit score, wallet
  ['Nisha Kapoor', 'lender', 'IN', null, 200_000_000], ['Arjun Reddy', 'lender', 'IN', null, 200_000_000], ['Leena Joshi', 'lender', 'IN', null, 200_000_000],
  ['Farah Khan', 'borrower', 'IN', 756], ['Manoj Pillai', 'borrower', 'IN', 688], ['Tara Sen', 'borrower', 'IN', 733],
  ['Nora Blake', 'lender', 'US', null, 5_000_000], ['Owen Price', 'lender', 'US', null, 5_000_000],
  ['Ivy Chen', 'borrower', 'US', 748], ['Luis Ortega', 'borrower', 'US', 691],
];
// who, months, amount in rupees or dollars, rate %, minimum score. Placed in this order, so some trade at once and the rest wait.
export const ORDERS = [
  ['Nisha', 12, 40_000, 12.5], ['Farah', 12, 40_000, 12.75], ['Arjun', 12, 60_000, 13], ['Tara', 12, 60_000, 13.25], ['Tara', 12, 25_000, 12.75], ['Leena', 12, 25_000, 12.5],
  ['Leena', 12, 50_000, 13.5], ['Manoj', 12, 50_000, 13.5], ['Nisha', 12, 30_000, 13.25], ['Farah', 12, 30_000, 13.25],
  ['Nisha', 12, 80_000, 13.25], ['Arjun', 12, 150_000, 13.5], ['Leena', 12, 120_000, 14], ['Arjun', 12, 200_000, 14.75], ['Leena', 12, 90_000, 12.75, 770],
  ['Manoj', 12, 60_000, 13], ['Tara', 12, 90_000, 12.5], ['Farah', 12, 140_000, 12], ['Manoj', 12, 110_000, 11.25],
  ['Arjun', 3, 30_000, 10.5], ['Tara', 3, 30_000, 10.5], ['Arjun', 3, 70_000, 10.75], ['Nisha', 3, 50_000, 11.25], ['Farah', 3, 40_000, 10.25], ['Manoj', 3, 60_000, 9.75],
  ['Leena', 6, 50_000, 11.5], ['Farah', 6, 50_000, 11.75], ['Nisha', 6, 90_000, 12], ['Leena', 6, 60_000, 12.5], ['Tara', 6, 70_000, 11.5], ['Manoj', 6, 50_000, 11],
  ['Nisha', 24, 80_000, 14.5], ['Manoj', 24, 80_000, 14.75], ['Arjun', 24, 160_000, 15], ['Leena', 24, 100_000, 15.75], ['Farah', 24, 120_000, 14.25], ['Tara', 24, 90_000, 13.5],
  ['Nora', 12, 500, 9.5], ['Ivy', 12, 500, 9.75], ['Owen', 12, 1_200, 10], ['Nora', 12, 2_000, 10.5], ['Ivy', 12, 900, 9.25], ['Luis', 12, 1_500, 8.75],
  ['Owen', 3, 800, 8.5], ['Luis', 3, 600, 8], ['Nora', 6, 1_000, 9.25], ['Ivy', 6, 700, 8.75], ['Owen', 24, 2_500, 11.25], ['Luis', 24, 1_800, 10.5],
];
