// Roster, time clock, leave, pay, permissions, checklists and branches, on a
// desktop and on a phone.
const { test, expect } = require('../restaurant');

const PHONE = { viewport: { width: 375, height: 740 } };
const shot = (page, name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }) : null);
const fits = async (page, name) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} fits the screen`).toBeLessThanOrEqual(0);
const ROLES = { manager: 'Manager', cashier: 'Cashier', chef: 'Chef', rider: 'Rider', waiter: 'Waiter' };
const employ = async (place, name, fields = {}) => {
  const { email, role } = place.people[name];
  return place.db('Staff').create({ name, email, phone: '03001234567', role: ROLES[role], status: 'Active', joiningDate: new Date('2020-01-01'), ...fields });
};
const today = async (place) => (await place.api(null, 'GET', '/api/settings')).businessDate;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const item = (page, name) => page.getByRole('listitem', { name, exact: true });
const save = async (page, name) => { await page.getByRole('dialog').getByRole('button', { name }).click(); await expect(page.getByRole('dialog')).toHaveCount(0); };

test('a shift is planned, published and seen by the person', async ({ place }) => {
  await employ(place, 'chef'); await employ(place, 'manager');
  const manager = await place.signIn('manager');
  await manager.goto('/admin/roster');
  await manager.getByRole('button', { name: 'Later' }).click();
  await item(manager, 'chef').getByRole('button', { name: /Add a shift/ }).first().click();
  await manager.getByLabel('Starts').fill('10:00');
  await manager.getByLabel('Ends').fill('18:00');
  await save(manager, 'Save shift');
  await expect(item(manager, 'chef').getByRole('button', { name: /10:00 to 18:00, draft/ })).toBeVisible();
  // Managers do not plan themselves.
  await expect(item(manager, 'manager').getByRole('button', { name: /Add a shift/ })).toHaveCount(0);

  const chef = await place.signIn('chef');
  await chef.goto('/chef/my-work');
  await expect(chef.getByText('No shifts are published yet.')).toBeVisible();
  await manager.getByRole('button', { name: 'Publish 1 shift' }).click();
  await expect(manager.getByRole('button', { name: 'All published' })).toBeDisabled();
  await shot(manager, 'p6-roster');
  await chef.reload();
  await expect(chef.getByText('10:00 to 18:00')).toBeVisible();
});

test('clocking in with a PIN, and correcting the hours with a reason', async ({ place }) => {
  await employ(place, 'chef'); await employ(place, 'cashier');
  const chef = await place.signIn('chef', PHONE);
  await chef.goto('/chef/my-work');
  await chef.getByLabel(/Choose a PIN/).fill('4821');
  await chef.getByRole('button', { name: 'Save PIN' }).click();
  await expect(chef.getByLabel(/New PIN/)).toHaveValue('');
  await fits(chef, 'my work');
  await shot(chef, 'p6-my-work-phone');

  const cashier = await place.signIn('cashier', PHONE);
  await cashier.goto('/admin/clock');
  const enter = async (pin, button) => {
    await cashier.getByRole('button', { name: /^chef/ }).click();
    await cashier.getByRole('textbox', { name: 'PIN' }).fill(pin);
    await cashier.getByRole('dialog').getByRole('button', { name: button }).click();
  };
  await enter('0000', 'Clock in');
  await expect(cashier.getByRole('textbox', { name: 'PIN' })).toHaveValue('');
  expect(await place.db('Attendance').countDocuments({ outAt: null, inAt: { $ne: null } })).toBe(0);
  await cashier.getByRole('textbox', { name: 'PIN' }).fill('4821');
  await save(cashier, 'Clock in');
  await expect(cashier.getByText(/Here since/)).toBeVisible();
  await fits(cashier, 'time clock');
  await shot(cashier, 'p6-clock-phone');
  await enter('4821', 'Clock out');
  await expect(cashier.getByText('Not clocked in')).toBeVisible();

  const manager = await place.signIn('manager', PHONE);
  await manager.goto('/admin/hours');
  await item(manager, 'chef').getByRole('button', { name: /^Change/ }).click();
  await manager.getByLabel('Came').fill('00:00');
  await manager.getByLabel('Left').fill('00:01');
  await manager.getByLabel('Reason').fill('Came at midnight');
  await save(manager, 'Save hours');
  await expect(item(manager, 'chef').getByText('corrected')).toBeVisible();
  await fits(manager, 'hours');
  await shot(manager, 'p6-hours-phone');
});

test('leave is asked for on a phone and answered in the office', async ({ place }) => {
  await employ(place, 'rider');
  const day = addDays(await today(place), 10);
  const rider = await place.signIn('rider', PHONE);
  await rider.goto('/rider/my-work');
  await rider.getByRole('button', { name: 'Ask for leave' }).click();
  await rider.getByLabel('First day').fill(day);
  await rider.getByLabel('Reason (optional)').fill('Wedding');
  await rider.getByRole('button', { name: 'Ask for leave' }).click();
  await expect(rider.getByText('Waiting for an answer')).toBeVisible();
  await fits(rider, 'rider my work');

  const manager = await place.signIn('manager');
  await manager.goto('/admin/roster');
  await manager.getByRole('button', { name: 'Decide' }).click();
  await expect(manager.getByRole('button', { name: 'Approve' })).toBeDisabled(); // paid or not is a decision
  await manager.getByRole('radio', { name: 'Not paid' }).check();
  await save(manager, 'Approve');
  await expect(item(manager, 'rider').getByText('Approved', { exact: true })).toBeVisible();
  await rider.reload();
  await expect(rider.getByText('Approved, not paid')).toBeVisible();
});

test('a month of pay: agreed, adjusted, approved, paid, and seen by the person', async ({ place }) => {
  await employ(place, 'chef');
  const admin = await place.signIn('admin');
  await admin.goto('/admin/pay');
  const chefRow = item(admin, 'chef');
  await expect(chefRow.getByText(/Pay not entered/)).toBeVisible();
  await chefRow.getByRole('button', { name: 'Set the pay of chef' }).click();
  await admin.getByLabel('Pay (Rs)').fill('30000');
  await save(admin, 'Save pay');
  await chefRow.getByRole('button', { name: /Add to or take off/ }).click();
  await admin.getByRole('button', { name: 'Add a line' }).click();
  await admin.getByLabel('Line 1: what for').fill('Eid bonus');
  await admin.getByLabel('Line 1: amount').fill('2000');
  await expect(admin.getByText('To receive:')).toContainText('32,000');
  await save(admin, 'Save');
  await expect(chefRow.getByText('Rs. 32,000').filter({ visible: true }).first()).toBeVisible(); // the new figure is what is approved
  await chefRow.getByRole('button', { name: 'Approve the pay of chef' }).click();
  await chefRow.getByRole('button', { name: 'Pay chef', exact: true }).click();
  await admin.getByLabel('Amount (Rs)').fill('12000');
  await save(admin, 'Record payment');
  await expect(chefRow.getByText(/20,000 left/)).toBeVisible();
  await shot(admin, 'p6-pay');
  await admin.setViewportSize(PHONE.viewport);
  await fits(admin, 'pay');
  await shot(admin, 'p6-pay-phone');
  const [expense] = await place.db('Expense').find().lean();
  expect(expense.amount).toBe(12000);

  const chef = await place.signIn('chef');
  await chef.goto('/chef/my-work');
  await expect(chef.getByText(/20,000 still to come/)).toBeVisible();
  const [file] = await Promise.all([chef.waitForEvent('download'), chef.getByRole('button', { name: /^Pay slip of/ }).click()]);
  expect(file.suggestedFilename()).toMatch(/^pay-slip-\d{4}-\d{2}\.pdf$/);

  const manager = await place.signIn('manager');
  await manager.goto('/admin/pay');
  await expect(manager).toHaveURL(/\/admin\/orders/);
});

test('one person gets an extra permission, and is signed out from afar', async ({ place }) => {
  await employ(place, 'cashier');
  const cashier = await place.signIn('cashier');
  await cashier.goto('/admin/roster');
  await expect(cashier).toHaveURL(/\/admin\/orders/);
  const admin = await place.signIn('admin');
  await admin.goto('/admin/staff');
  await admin.getByRole('button', { name: 'Add staff' }).click();
  await expect(admin.getByRole('dialog').getByLabel('Full name')).toBeVisible();
  await admin.keyboard.press('Escape');
  await admin.getByRole('button', { name: 'View profile of cashier' }).click();
  await expect(admin.getByText('Sign-in', { exact: true }).last()).toBeVisible();
  await admin.goto('/admin/staff');
  const open = async () => { await admin.getByRole('button', { name: 'Access of cashier' }).click(); await expect(admin.getByRole('dialog').getByRole('switch').first()).toBeVisible(); };
  await open();
  await admin.getByRole('dialog').getByLabel(/Plan shifts/).check();
  await expect(admin.getByText('Added', { exact: true })).toBeVisible();
  await shot(admin, 'p6-access');
  await save(admin, 'Save');
  await cashier.goto('/admin/roster');
  await expect(cashier.getByRole('heading', { name: 'Roster' })).toBeVisible();
  await open();
  await save(admin, 'Sign out everywhere');
  await cashier.goto('/admin/orders');
  await expect(cashier).toHaveURL(/login/);
});

test('a waiter signs in to the tables and ticks off a checklist', async ({ place }) => {
  await place.hire('waiter'); await employ(place, 'waiter');
  const admin = await place.signIn('admin');
  await admin.goto('/admin/checklists');
  await admin.getByRole('button', { name: 'Add checklist' }).click();
  await admin.getByLabel('Name').fill('Opening');
  await admin.getByRole('textbox', { name: 'Task 1' }).fill('Switch on the lights');
  await admin.getByRole('button', { name: 'Add a task' }).click();
  await admin.getByRole('textbox', { name: 'Task 2' }).fill('Check the fridge');
  await save(admin, 'Save checklist');
  const waiter = await place.signIn('waiter', PHONE);
  await expect(waiter).toHaveURL(/\/admin\/tables/);
  await waiter.goto('/admin/checklists');
  await waiter.getByLabel(/Switch on the lights/).click();
  await expect(waiter.getByText(/1 of 2 done/)).toBeVisible();
  await fits(waiter, 'checklists');
  await waiter.goto('/admin/reports');
  await expect(waiter).toHaveURL(/\/admin\/tables/);
  await admin.reload();
  await expect(admin.getByText(/^waiter,/)).toBeVisible();
});

test('a second branch: customers choose it, and its staff see only its orders', async ({ place }) => {
  await employ(place, 'manager');
  const admin = await place.signIn('admin');
  await admin.goto('/admin/branches');
  await admin.getByRole('button', { name: 'Add branch' }).click();
  await admin.getByLabel('Name').fill('Gulberg');
  await admin.getByLabel('Address').fill('12 Main Boulevard');
  await save(admin, 'Save branch');
  await expect(item(admin, 'Gulberg')).toBeVisible();

  const customer = await place.customer('customer', PHONE);
  const order = async (branch) => {
    await customer.goto(`/menu/${place.karahi._id}`);
    await customer.getByRole('button', { name: /Add to cart/ }).click();
    await customer.goto('/checkout');
    await customer.getByRole('radio', { name: /^Pickup/ }).check();
    await customer.getByLabel('Phone Number').fill('03001112222');
    await customer.getByRole('button', { name: 'Continue to Payment' }).click();
    await expect(customer.getByText('Please choose where you will collect your order.')).toBeVisible();
    await customer.getByLabel('Where will you collect it?').selectOption({ label: branch });
    await fits(customer, 'checkout');
    await customer.getByRole('button', { name: 'Continue to Payment' }).click();
    await customer.getByRole('radio', { name: /^Cash/ }).check();
    await customer.getByRole('button', { name: /Review/ }).click();
    await customer.getByRole('button', { name: /^Place order/ }).click();
    await expect(customer).toHaveURL(/\/order-success\?id=/);
    return place.lastOrder();
  };
  const there = await order('Gulberg, 12 Main Boulevard');
  expect(there.branch).toBeTruthy();
  await customer.goto(`/track/${there._id}`);
  await expect(customer.getByText('Collect at Gulberg, 12 Main Boulevard')).toBeVisible();

  // The manager works at the main branch.
  const manager = await place.signIn('manager');
  await manager.goto('/admin/orders');
  await manager.waitForLoadState('networkidle');
  await expect(manager.getByText(new RegExp(there.orderNumber))).toHaveCount(0);
  await admin.goto('/admin/orders');
  await expect(admin.getByText(new RegExp(there.orderNumber)).first()).toBeVisible();
  await admin.getByLabel('Branch', { exact: true }).click({ trial: true }); // nothing covers it
  const main = await admin.getByLabel('Branch', { exact: true }).locator('option').nth(1).textContent();
  await admin.getByLabel('Branch', { exact: true }).selectOption({ label: main });
  await admin.waitForLoadState('networkidle');
  await expect(admin.getByLabel('Branch', { exact: true })).toHaveValue('main');
  await expect(admin.getByText(new RegExp(there.orderNumber))).toHaveCount(0);
  await admin.goto('/admin/closing');
  await expect(admin.getByText(/The day is closed for all branches together/)).toBeVisible();
  await admin.goto('/admin/branches');
  await expect(admin.getByRole('listitem', { name: 'Gulberg' })).toBeVisible();
  await shot(admin, 'p6-branches');
  await admin.setViewportSize(PHONE.viewport);
  await fits(admin, 'branches');
  await admin.getByRole('button', { name: 'Open the menu' }).click();
  await admin.getByRole('dialog').getByLabel('Branch', { exact: true }).click({ trial: true });
  await admin.keyboard.press('Escape');
  await shot(admin, 'p6-branches-phone');

  // The kitchen is full: the customer reads why.
  await manager.goto('/admin/branches');
  await expect(item(manager, 'Gulberg')).toHaveCount(0);
  await manager.getByRole('button', { name: /Stop online orders/ }).click();
  await manager.getByLabel('Reason (optional)').fill('The kitchen is full');
  await save(manager, 'Stop online orders');
  await expect(manager.getByText('Customers read: The kitchen is full')).toBeVisible();
  await customer.goto(`/menu/${place.karahi._id}`);
  await customer.getByRole('button', { name: /Add to cart/ }).click();
  await customer.goto('/checkout');
  await customer.getByRole('radio', { name: /^Pickup/ }).check();
  await customer.getByLabel('Where will you collect it?').selectOption('main');
  await expect(customer.getByText(/The kitchen is full/)).toBeVisible();
});
