// Words for money, shared by the finance pages. Amounts show paisa only when
// there are any.
export const money = (amount) => {
  const value = Number(amount || 0);
  return `${value < 0 ? '−' : ''}Rs. ${Math.abs(value).toLocaleString(undefined, { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`;
};

export const differenceText = (n) => (n === 0 ? 'Matches' : `${money(Math.abs(n))} ${n > 0 ? 'too much' : 'missing'}`);

const ACCOUNTS = { cash: 'Cash', drawer: 'My cash drawer', other_cash: 'Cash not from a drawer', other: 'Not recorded', Bank: 'Bank transfer', Online: 'Online payment', online: 'Online payment', cod: 'Cash', card: 'Card' };
export const accountName = (account) => ACCOUNTS[account] || account || 'Not recorded';

export const toPaisa = (amount) => Math.round(Number(amount || 0) * 100) / 100;
/** What of a payment was not given back yet. */
export const leftOf = (payment) => toPaisa(payment.amount - (payment.refundedAmount || 0));

export const personName = (p) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '');

/** "Sat, 27 Dec 2026" for a business day (YYYY-MM-DD), whatever the time zone. */
export const dayName = (day, options = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) => (
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' }));

export const CATEGORIES = ['Ingredients', 'Salary', 'Utilities', 'Rent', 'Marketing', 'Maintenance', 'Other'];

/** Save a file the server made. */
export const download = async (api, url, fileName) => {
  const { data } = await api.get(url, { responseType: 'blob' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(data);
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};
