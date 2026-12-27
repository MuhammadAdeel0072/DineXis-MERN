// What each staff role may do. Routes name a permission, not a role, so this
// table is the whole answer to "who can do that?".
const ROLE_PERMISSIONS = {
  manager: [
    'orders.view', 'orders.manage', 'orders.cancel', 'menu.manage', 'menu.availability', 'stock.manage', 'stock.record',
    'payments.view', 'payments.verify', 'payments.refund', 'reports.sales',
    'pos.use', 'tables.use', 'tables.manage', 'reservations.manage', 'expenses.record', 'expenses.manage', 'finance.view', 'day.close', 'feedback.manage', 'shifts.manage', 'riders.assign', 'riders.settle', 'staff.invite', 'audit.view',
  ],
  cashier: [
    'orders.view', 'orders.handover', 'menu.availability', 'payments.view', 'payments.verify', 'pos.use', 'tables.use', 'reservations.manage', 'expenses.record', 'riders.settle',
  ],
  chef: ['menu.availability', 'stock.record'],
  rider: [],
};

/** An admin may do everything, including what is named only by admin routes. */
const can = (user, permission) => user?.role === 'admin'
  || Boolean(ROLE_PERMISSIONS[user?.role]?.includes(permission));

const permissionsOf = (user) => (user?.role === 'admin' ? ['*'] : ROLE_PERMISSIONS[user?.role] || []);

// Whom a manager may add or invite: only roles below their own.
const BELOW_MANAGER = ['Chef', 'Rider', 'Cashier', 'Waiter'];
const mayInvite = (user, staffRole) => user?.role === 'admin'
  || (can(user, 'staff.invite') && BELOW_MANAGER.includes(staffRole));

module.exports = { mayInvite, can, permissionsOf, ROLE_PERMISSIONS };
