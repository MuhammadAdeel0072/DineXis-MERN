// The permission each page needs. Pages not listed are for the owner only.
// The server checks every request again.
export const PAGE_PERMISSION = {
  '/orders': 'orders.view',
  '/counter': 'pos.use',
  '/tables': 'tables.use',
  '/takeaway': 'pos.use',
  '/reservations': 'reservations.manage',
  '/shifts': 'pos.use',
  '/riders': 'riders.settle',
  '/areas': 'orders.manage',
  '/feedback': 'feedback.manage',
  '/finance': 'finance.view',
  '/expenses': 'expenses.record',
  '/closing': 'day.close',
  '/payments': 'payments.view',
  '/menu': 'menu.manage',
  '/stock': 'stock.manage',
  '/staff': 'staff.invite',
  '/reports': 'reports.sales',
  '/activity': 'audit.view',
};

export const mayOpen = (can, path) => can(PAGE_PERMISSION[path] || 'owner');
