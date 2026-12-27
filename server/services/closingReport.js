// A closed day as rows, for the PDF, the Excel file and the owner's email.
const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString('en-US')}`;
const ACCOUNT = { cash: 'Cash', other_cash: 'Cash not from a drawer', other: 'Other' };
const accountName = (account) => ACCOUNT[account] || account;
const difference = (n) => (n === 0 ? 'Matches' : `${rupees(Math.abs(n))} ${n > 0 ? 'too much' : 'missing'}`);

const summaryRows = ({ figures }) => [
  ['Sales', 'After tax and refunds', rupees(figures.sales.net)],
  ['Sales', `Received in ${figures.sales.payments} payments`, rupees(figures.sales.received)],
  ['Sales', 'Tax collected', rupees(figures.sales.tax)],
  ['Sales', 'Refunds', rupees(figures.sales.refunds)],
  ['Expenses', 'Recorded expenses', rupees(figures.expenses.total)],
  ...(figures.profit ? [['Result', 'Sales less recorded expenses', rupees(figures.profit.result)]] : []),
  ['Cash', 'Difference in drawers and rider cash', difference(figures.cash.difference)],
];

const closingRows = (closing) => {
  const { figures } = closing;
  return {
    title: `Daily Closing ${closing.day}`,
    headers: ['Section', 'Description', 'Value'],
    rows: [
      ...summaryRows(closing),
      ['Orders', 'Placed', figures.orders.placed || '0'],
      ['Orders', 'Cancelled', figures.orders.cancelled || '0'],
      ...figures.accounts.flatMap((a) => [
        [accountName(a.account), 'Received', rupees(a.received)],
        [accountName(a.account), 'Refunds and expenses', rupees(a.refunds + a.expenses)],
      ]),
      ...Object.entries(figures.expenses.byCategory).map(([category, amount]) => ['Expenses', category, rupees(amount)]),
      ...figures.cash.drawers.map((d) => ['Drawer', `${d.cashier}: expected ${rupees(d.expected)}, counted ${rupees(d.counted)}${d.reason ? `. ${d.reason}` : ''}`, difference(d.difference)]),
      ...figures.cash.settlements.filter((s) => s.difference !== 0).map((s) => ['Rider cash', `${s.rider}: ${s.reason || ''}`, difference(s.difference)]),
      ...figures.cash.takenOut.map((t) => ['Taken out', `${t.cashier}: ${t.reason} (not recorded as an expense)`, rupees(t.amount)]),
      ...closing.leftOpen.map((c) => ['Left open', `${c.label} (${c.count}): ${c.reason}`, c.amount === undefined ? '' : rupees(c.amount)]),
      ['Closed', `By ${closing.closedByName}${closing.note ? `. ${closing.note}` : ''}`, new Date(closing.closedAt).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })],
    ],
  };
};

module.exports = { closingRows, summaryRows };
