// What staff may do. Routes name a permission, not a role: the usual ones of
// each role are here, and an owner may change single ones for one person.
const ROLE_PERMISSIONS = {
  manager: [
    'orders.view', 'orders.manage', 'orders.cancel', 'menu.manage', 'menu.availability', 'stock.manage', 'stock.record',
    'payments.view', 'payments.verify', 'payments.refund', 'reports.sales',
    'pos.use', 'tables.use', 'tables.manage', 'reservations.manage', 'expenses.record', 'expenses.manage', 'finance.view', 'day.close', 'feedback.manage', 'shifts.manage', 'riders.assign', 'riders.settle', 'staff.invite', 'audit.view',
    'staff.schedule', 'staff.hours', 'clock.use', 'ordering.pause', 'checklists.use',
  ],
  cashier: [
    'orders.view', 'orders.handover', 'menu.availability', 'payments.view', 'payments.verify', 'pos.use', 'tables.use', 'reservations.manage', 'expenses.record', 'riders.settle', 'clock.use', 'checklists.use',
  ],
  waiter: ['tables.use', 'checklists.use'],
  chef: ['menu.availability', 'stock.record', 'checklists.use'],
  rider: ['checklists.use'],
};

// What an owner may add for one person. Inviting staff stays with managers.
// The kitchen and rider apps have no screens for anything more.
const ADDABLE = {
  manager: ['integrations.view'],
  cashier: ROLE_PERMISSIONS.manager.filter((p) => p !== 'staff.invite'),
  waiter: ['orders.view', 'orders.handover', 'menu.availability', 'payments.view', 'payments.verify', 'pos.use', 'reservations.manage', 'clock.use'],
  chef: [],
  rider: [],
};

const LABELS = {
  'orders.view': 'See all orders',
  'orders.manage': 'Move orders along and change them',
  'orders.handover': 'Hand over pickup orders',
  'orders.cancel': 'Cancel orders and dishes',
  'tables.use': 'Take orders at tables',
  'tables.manage': 'Set up tables',
  'reservations.manage': 'Manage bookings',
  'pos.use': 'Use the counter and a cash drawer',
  'shifts.manage': 'Check and approve cash drawers',
  'payments.view': 'See payments',
  'payments.verify': 'Check transfers',
  'payments.refund': 'Give refunds',
  'expenses.record': 'Record expenses from their drawer',
  'expenses.manage': 'Record and cancel all expenses except salaries',
  'finance.view': 'See the day’s money',
  'day.close': 'Compare accounts and close the day',
  'reports.sales': 'See sales and stock reports',
  'menu.availability': 'Mark dishes as sold out',
  'menu.manage': 'Change dishes and prices',
  'stock.record': 'Count stock and record waste',
  'stock.manage': 'Manage stock, recipes and buying',
  'riders.assign': 'Give orders to riders',
  'riders.settle': 'Receive cash from riders',
  'feedback.manage': 'Read and answer feedback',
  'staff.invite': 'Add and invite staff',
  'staff.schedule': 'Plan shifts and decide on leave',
  'staff.hours': 'Correct hours and set PINs',
  'clock.use': 'Open the time clock',
  'ordering.pause': 'Stop and start online orders',
  'checklists.use': 'Tick off checklists',
  'audit.view': 'See the activity list',
  'integrations.view': 'See connections to other services and what was sent',
};

// What a permission is of no use without.
const NEEDS = {
  'orders.manage': 'orders.view', 'orders.handover': 'orders.view', 'orders.cancel': 'orders.view', 'tables.manage': 'tables.use', 'shifts.manage': 'pos.use',
  'payments.verify': 'payments.view', 'payments.refund': 'payments.view', 'expenses.manage': 'expenses.record', 'day.close': 'finance.view',
  'menu.manage': 'menu.availability', 'stock.manage': 'stock.record',
};

const usualOf = (role) => ROLE_PERMISSIONS[role] || [];
/** Everything that can be on or off for a role. */
const choicesFor = (role) => Object.keys(LABELS).filter((p) => usualOf(role).includes(p) || ADDABLE[role]?.includes(p));

/** An admin may do everything, including what is named only by admin routes. */
const can = (user, permission) => {
  if (user?.role === 'admin') return true;
  const { added, removed } = user?.permissionChanges || {};
  if (removed?.includes(permission)) return false;
  return usualOf(user?.role).includes(permission)
    || Boolean(added?.includes(permission) && ADDABLE[user?.role]?.includes(permission));
};

const permissionsOf = (user) => (user?.role === 'admin' ? ['*'] : choicesFor(user?.role).filter((p) => can(user, p)));

// Whom a manager may add or invite: only roles below their own.
const BELOW_MANAGER = ['Chef', 'Rider', 'Cashier', 'Waiter'];
const mayInvite = (user, staffRole) => user?.role === 'admin'
  || (can(user, 'staff.invite') && BELOW_MANAGER.includes(staffRole));

module.exports = { mayInvite, can, permissionsOf, choicesFor, usualOf, LABELS, NEEDS, ROLE_PERMISSIONS, BELOW_MANAGER };
