const { test, expect } = require('../restaurant');

const DAY = 24 * 3600 * 1000;

test('a deal lowers the price only while it runs', async ({ place }) => {
  const deal = { title: 'Half price', description: 'Half', discountPercentage: 50, isActive: true, productId: place.karahi._id };
  await place.db('Deal').create({ ...deal, title: 'Old deal', startDate: new Date(Date.now() - 9 * DAY), endDate: new Date(Date.now() - 3 * DAY) });
  const admin = await place.signIn('admin');
  await admin.goto('/admin/deals');
  await expect(admin.getByText('Ended', { exact: true })).toBeVisible();
  expect((await place.buy(await place.customer())).totalPrice).toBe(500);
  await place.db('Deal').create({ ...deal, startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + DAY) });
  await admin.reload();
  await expect(admin.getByText('Running', { exact: true })).toBeVisible();
  expect((await place.buy(await place.customer('second'))).totalPrice).toBe(250);
});

test('past reservations move to an archive that staff can still read', async ({ place }) => {
  const booking = { user: place.people.rider.id, phone: '03001234567', reservationTime: '19:00', numberOfGuests: 4, advanceAmount: 500, paymentReference: 'ADV-77' };
  await place.db('Reservation').create({ ...booking, reservationDate: new Date(Date.now() - 5 * DAY), specialRequests: 'Window table' });
  const admin = await place.signIn('admin');
  await admin.goto('/admin/reservations');
  await expect(admin.getByRole('button', { name: 'Archive past reservations' })).toBeEnabled();
  admin.on('dialog', (dialog) => dialog.accept());
  await admin.getByRole('button', { name: 'Archive past reservations' }).click();
  await expect(admin.getByText('No reservations yet')).toBeVisible();
  await admin.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(admin.getByText('Window table')).toBeVisible();
  await expect(admin.getByText(/ADV-77/)).toBeVisible();
  await expect(admin.getByRole('button', { name: /confirm|cancel/i })).toHaveCount(0);
  expect(await place.db('Reservation').countDocuments()).toBe(1);
});

test('settings mark the figures nobody has decided', async ({ place }) => {
  const admin = await place.signIn('admin');
  await admin.goto('/admin/settings');
  await expect(admin.getByText('(not decided yet)')).toHaveCount(6);
  await admin.getByLabel(/Delivery fee/i).fill('120');
  await admin.getByRole('button', { name: /save/i }).click();
  await expect(admin.getByText('(not decided yet)')).toHaveCount(1); // the tax, which has a table of its own
  await expect(admin.getByRole('heading', { name: /^Tax/ })).toContainText('(not decided yet)');
  expect((await place.db('BusinessSettings').findOne().lean()).deliveryFee).toBe(120);
});

test('attendance opens on the restaurant\'s day and locks once saved', async ({ place }) => {
  const settings = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'].map((timezone) => ({ timezone, businessDayStartHour: 0 }));
  const { businessDate } = require('../../server/services/businessDay');
  const now = new Date();
  const other = settings.find((s) => businessDate(now, s) !== now.toISOString().slice(0, 10));
  await place.db('BusinessSettings').updateOne({}, { $set: other }, { upsert: true });
  await place.db('Staff').deleteMany({});
  await place.db('Staff').create({ name: 'Test Waiter', email: 'waiter@example.com', phone: '03001234567', role: 'Waiter', status: 'Active' });
  const admin = await place.signIn('admin');
  const open = async () => {
    await admin.goto('/admin/staff');
    await admin.getByRole('button', { name: 'Attendance' }).or(admin.getByRole('tab', { name: 'Attendance' })).first().click();
  };
  await open();
  await expect(admin.locator('input[type=date]')).toHaveValue(businessDate(new Date(), other));
  await admin.getByRole('row', { name: /Test Waiter/ }).getByRole('button', { name: /Present/ }).click();
  await admin.getByRole('button', { name: 'Save Attendance' }).click();
  await expect(admin.getByText('Attendance Locked')).toBeVisible();
  await open(); // read back from the server
  await expect(admin.getByText('Attendance Locked')).toBeVisible();
});

const PAGES = {
  admin: ['', 'menu', 'deals', 'orders', 'schedule', 'reservations', 'payments', 'staff', 'users', 'reports', 'stock', 'stock?tab=recipes', 'stock?tab=buying', 'stock?tab=suppliers', 'stock?tab=waste', 'stock?tab=dishes', 'counter', 'tables', 'takeaway', 'shifts', 'riders', 'activity', 'settings', 'subscriptions', 'areas', 'feedback'],
  chef: ['', 'orders', 'ready', 'availability', 'stock', 'alerts', 'settings'],
  rider: ['', 'orders', 'cash', 'profile'],
};
for (const [role, paths] of Object.entries(PAGES)) {
  test(`every ${role} page opens`, async ({ place }) => {
    await place.buy(await place.customer());
    const page = await place.signIn(role);
    for (const path of paths) {
      await page.goto(`/${role}/${path}`);
      await expect(page.getByRole('heading').first(), path).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expect(page.locator('.dx-alert-error'), path).toHaveCount(0);
      await expect(page.locator('.dx-skeleton'), path).toHaveCount(0);
    }
  });
}
test('every customer page opens, also on a phone', async ({ place }) => {
  const page = await place.customer('customer', { viewport: { width: 375, height: 740 } });
  for (const path of ['', 'menu', `menu/${place.karahi._id}`, 'cart', 'orders', 'order-history', 'help', 'reservation', 'profile', 'plans', 'plans/new', 'subscriptions', 'settings', 'notifications', 'profile?tab=address', 'profile?tab=notifications']) {
    await page.goto(`/${path}`);
    await expect(page.getByRole('heading').first(), path).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.dx-alert-error'), path).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${path} fits the screen`).toBeLessThanOrEqual(0);
  }
});

test.describe('Without live updates, as on Vercel today', () => {
  test('orders still reach the kitchen, the office and the customer', async ({ place }) => {
    test.setTimeout(150_000);
    const url = place.stack.polling;
    const chef = await place.signIn('chef', { url });
    await chef.goto('/chef/orders');
    const manager = await place.signIn('manager', { url });
    await manager.goto('/admin/orders');
    const customer = await place.customer('customer', { url });
    const order = await place.buy(customer);
    // No page is reloaded below.
    await expect(chef.getByRole('heading', { name: order.orderNumber })).toBeVisible({ timeout: 20_000 });
    await expect(manager.getByText(new RegExp(order.orderNumber)).first()).toBeVisible({ timeout: 40_000 });
    await customer.goto(`/track/${order._id}`);
    await chef.getByRole('button', { name: 'Start Cooking' }).click();
    await expect(customer.getByText(/preparing|being cooked|cooking/i).first()).toBeVisible({ timeout: 30_000 });
  });

  test('screens recover when the connection drops and returns', async ({ place }) => {
    const chef = await place.signIn('chef');
    await chef.goto('/chef/orders');
    await expect(chef.getByText('No Active Orders')).toBeVisible();
    await chef.context().setOffline(true);
    const order = await place.buy(await place.customer());
    await chef.context().setOffline(false);
    await expect(chef.getByRole('heading', { name: order.orderNumber })).toBeVisible({ timeout: 25_000 });
  });
});
