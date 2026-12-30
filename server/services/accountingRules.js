// A closed day as one balanced entry for the books. No database here.
const { httpError } = require('./httpError');
const { round } = require('./money');

// What the owner connects to an account of their accounting program.
const ACCOUNTS = [
  { key: 'sales', label: 'Sales, before tax', needed: true },
  { key: 'tax', label: 'Tax collected', needed: true },
  { key: 'cash', label: 'Cash in the restaurant', needed: true },
  { key: 'EasyPaisa', label: 'EasyPaisa account' },
  { key: 'JazzCash', label: 'JazzCash account' },
  { key: 'Bank', label: 'Bank transfers' },
  { key: 'Online', label: 'Online payments on their way to you' },
  { key: 'other_cash', label: 'Other cash, such as your own' },
  { key: 'other', label: 'Older payments without an account' },
  { key: 'difference', label: 'Cash too much or too little' },
  { key: 'suppliers', label: 'Owed to suppliers' },
  { key: 'expense:Ingredients', label: 'Ingredients' },
  { key: 'expense:Salary', label: 'Salaries' },
  { key: 'expense:Utilities', label: 'Utilities' },
  { key: 'expense:Rent', label: 'Rent' },
  { key: 'expense:Marketing', label: 'Marketing' },
  { key: 'expense:Maintenance', label: 'Maintenance' },
  { key: 'expense:Other', label: 'Other expenses' },
];
const LABEL = Object.fromEntries(ACCOUNTS.map((a) => [a.key, a.label]));

const missingAccounts = (chosen = {}) => ACCOUNTS.filter((a) => a.needed && !chosen?.[a.key]).map((a) => `Account for “${a.label}”`);

/**
 * Lines of { account, amount, text }: what comes in or is spent is positive
 * (debit), what it came from is negative (credit). They add up to zero.
 *   figures   of the DayClose
 *   extras    { bought, paidToSuppliers } of that day
 */
const dayLines = (figures, { bought = 0, paidToSuppliers = 0 } = {}) => {
  const lines = [];
  const add = (key, amount, text) => { if (round(amount)) lines.push({ key, amount: round(amount), text }); };
  for (const row of figures.accounts) {
    add(row.account, row.received - row.refunds, 'Received, less refunds');
    add(row.account, -row.expenses, 'Expenses paid');
  }
  add('sales', -figures.sales.net, 'Sales, less refunds');
  add('tax', -figures.sales.tax, 'Tax collected');
  for (const [category, amount] of Object.entries(figures.expenses.byCategory)) {
    add(`expense:${category}`, category === 'Ingredients' ? amount - paidToSuppliers : amount, category === 'Ingredients' ? 'Ingredients bought and paid at once' : category);
  }
  // A bill counts when the goods arrive; paying it only lowers what is owed.
  add('suppliers', paidToSuppliers, 'Paid to suppliers');
  add('expense:Ingredients', bought, 'Goods from suppliers');
  add('suppliers', -bought, 'Bills from suppliers');
  add('cash', figures.cash.difference, 'Cash counted, compared with the records');
  add('difference', -figures.cash.difference, 'Cash too much or too little');
  const off = round(lines.reduce((sum, l) => sum + l.amount, 0));
  if (off) throw httpError(409, `This day does not add up: it is Rs ${off} off`);
  return lines;
};

const withAccounts = (lines, chosen = {}) => {
  const missing = [...new Set(lines.filter((l) => !chosen[l.key]).map((l) => l.key))];
  if (missing.length) return { missing: missing.map((key) => LABEL[key] || key) };
  return { lines: lines.map(({ key, amount, text }) => ({ account: chosen[key], amount, text })) };
};

const totals = (lines) => {
  const sums = {};
  for (const { account, amount } of lines) sums[account] = round((sums[account] || 0) + amount);
  return sums;
};
/** Accounts whose sum here and there is not the same. */
const compareLines = (here, there) => {
  const [a, b] = [totals(here), totals(there)];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => round((a[k] || 0) - (b[k] || 0)) !== 0).map((account) => ({ account, here: a[account] || 0, there: b[account] || 0 }));
};

module.exports = { ACCOUNTS, missingAccounts, dayLines, withAccounts, compareLines };
