// What each staff role may do. Routes name a permission, not a role, so this
// table is the whole answer to "who can do that?".
const ROLE_PERMISSIONS = {
  manager: [
    'orders.view', 'orders.manage', 'orders.cancel', 'menu.availability', 'stock.manage',
    'payments.view', 'payments.verify', 'payments.refund', 'reports.sales',
    'pos.use', 'shifts.manage', 'riders.assign', 'riders.settle', 'staff.invite', 'audit.view',
  ],
  cashier: [
    'orders.view', 'orders.handover', 'menu.availability', 'payments.view', 'payments.verify', 'pos.use', 'riders.settle',
  ],
  chef: ['menu.availability'],
  rider: [],
};

/** An admin may do everything, including what is named only by admin routes. */
const can = (user, permission) => user?.role === 'admin'
  || Boolean(ROLE_PERMISSIONS[user?.role]?.includes(permission));

const permissionsOf = (user) => (user?.role === 'admin' ? ['*'] : ROLE_PERMISSIONS[user?.role] || []);

module.exports = { can, permissionsOf, ROLE_PERMISSIONS };
