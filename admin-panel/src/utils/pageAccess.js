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
  '/roster': 'staff.schedule',
  '/hours': 'staff.hours',
  '/clock': 'clock.use',
  '/branches': 'ordering.pause',
  '/checklists': 'checklists.use',
  '/reports': 'reports.sales',
  '/insights': 'reports.sales',
  '/activity': 'audit.view',
  '/integrations': 'integrations.view',
};

// Everyone's own pages.
const MY_WORK = '/my-work';
const OWN = [MY_WORK, '/security'];

export const mayOpen = (can, path) => OWN.includes(path) || can(PAGE_PERMISSION[path] || 'owner');
/** Where someone lands who may not open the page they asked for. */
export const firstPage = (can) => ['/orders', '/tables', '/counter'].find((path) => mayOpen(can, path)) || MY_WORK;
