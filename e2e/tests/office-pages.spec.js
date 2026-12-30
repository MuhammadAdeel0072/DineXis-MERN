// The pages of the office that set up the restaurant: menu, deals, opening
// hours, meal plans and staff.
const { test, expect } = require('../restaurant');

const PHONE = { viewport: { width: 375, height: 740 } };
const DAY = 86_400_000;
const item = (page, name) => page.getByRole('listitem', { name, exact: true });
const fits = async (page, name) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} fits the screen`).toBeLessThanOrEqual(0);

test('a dish is added with sizes, sold out, found, renamed and deleted', async ({ place }) => {
  const admin = await place.signIn('admin');
  await admin.goto('/admin/menu');
  await admin.getByRole('button', { name: 'Categories' }).click();
  await admin.getByLabel('New category').fill('Sweets');
  await admin.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(item(admin, 'Sweets')).toBeVisible();
  await expect(admin.getByRole('button', { name: 'Delete category Main' })).toHaveCount(0); // it has a dish
  await admin.getByRole('button', { name: 'Close', exact: true }).click();

  await admin.getByRole('button', { name: 'Add dish' }).click();
  const form = admin.getByRole('dialog');
  await form.getByLabel('Name', { exact: true }).fill('Kulfi');
  await form.getByLabel('Category').selectOption('Sweets');
  await form.getByLabel('Description').fill('Cold and sweet');
  await form.getByLabel('Price (Rs.)').fill('200');
  await form.getByRole('button', { name: 'Add a size' }).click();
  await form.getByLabel('Size 1', { exact: true }).fill('Half');
  await form.getByRole('button', { name: 'Add a size' }).click();
  await form.getByLabel('Size 2', { exact: true }).fill('half');
  await form.getByLabel('Price of size 2').fill('350');
  await form.getByRole('button', { name: 'Save dish' }).click();
  await expect(form.getByRole('alert')).toContainText('Two sizes have the same name');
  await form.getByLabel('Size 2', { exact: true }).fill('Full');
  await form.getByRole('button', { name: 'Save dish' }).click();
  await expect(form).toHaveCount(0);
  await expect(item(admin, 'Kulfi')).toContainText('Rs. 200 to 350');
  const saved = () => place.db('Product').findOne({ name: 'Kulfi' }).lean();
  expect(await saved()).toMatchObject({ price: 200, hasVariants: true, category: 'Sweets' });

  await admin.getByRole('button', { name: 'Mark Kulfi sold out' }).click();
  await expect.poll(async () => (await saved()).isAvailable).toBe(false);
  await admin.getByRole('button', { name: /^Sold out 1/ }).click();
  await expect(item(admin, 'Kulfi')).toBeVisible();
  await expect(item(admin, 'Karahi')).toHaveCount(0);
  // The search at the top leads to the dish.
  await admin.goto('/admin/menu?search=kul');
  await expect(item(admin, 'Kulfi')).toBeVisible();
  await expect(item(admin, 'Karahi')).toHaveCount(0);

  await admin.getByRole('button', { name: 'Edit Kulfi' }).click();
  await expect(form.getByLabel('For sale')).not.toBeChecked();
  await form.getByRole('button', { name: 'Remove size Half' }).click();
  await form.getByRole('button', { name: 'Remove size Full' }).click();
  await form.getByLabel('Price (Rs.)').fill('250');
  await form.getByRole('button', { name: 'Save dish' }).click();
  await expect(form).toHaveCount(0);
  expect(await saved()).toMatchObject({ price: 250, hasVariants: false, variants: [], isAvailable: false });
  admin.on('dialog', (dialog) => dialog.accept());
  await admin.getByRole('button', { name: 'Edit Kulfi' }).click();
  await admin.getByRole('button', { name: 'Delete dish' }).click();
  await expect(form).toHaveCount(0);
  expect(await saved()).toBeNull();
});

test('a deal is written, stopped and switched on again', async ({ place }) => {
  const admin = await place.signIn('admin');
  await admin.goto('/admin/deals');
  await admin.getByRole('button', { name: 'Create deal' }).click();
  await expect(admin.getByLabel('Title')).toBeFocused();
  await admin.getByLabel('Title').fill('Friday');
  await admin.getByLabel('For a dish or category').selectOption({ label: 'Karahi' });
  await admin.getByLabel('Discount', { exact: true }).fill('20');
  await admin.getByRole('button', { name: 'Start this deal' }).click();
  await expect(item(admin, 'Friday')).toContainText('20% off Karahi');
  await expect(item(admin, 'Friday')).toContainText('Running');
  await admin.getByRole('button', { name: 'Stop deal Friday' }).click();
  await expect(item(admin, 'Friday')).toContainText('Switched off');
  await admin.getByRole('button', { name: 'Switch on deal Friday' }).click();
  await expect(item(admin, 'Friday')).toContainText('Running');
  await admin.getByRole('button', { name: 'Edit deal Friday' }).click();
  const form = admin.getByRole('dialog');
  await form.getByLabel('Percentage or fixed amount').selectOption('amount');
  await form.getByLabel('Discount', { exact: true }).fill('75');
  await form.getByRole('button', { name: 'Save deal' }).click();
  await expect(item(admin, 'Friday')).toContainText('Rs. 75 off Karahi');
  expect(await place.db('Deal').findOne().lean()).toMatchObject({ discountPercentage: 0, discountAmount: 75, isActive: true });
  expect((await place.buy(await place.customer())).totalPrice).toBe(425);
});

test('opening hours are changed for one day, and never closed for all', async ({ place }) => {
  const admin = await place.signIn('admin', PHONE);
  await admin.goto('/admin/schedule');
  const day = item(admin, 'Tuesday');
  await expect(admin.getByRole('button', { name: 'Save hours' })).toBeDisabled();
  await day.getByLabel('Tuesday opens at').fill('12:00');
  await day.getByLabel('Tuesday closes at').fill('01:30');
  await expect(day).toContainText('next day');
  await fits(admin, 'opening hours');
  await admin.getByRole('button', { name: 'Save hours' }).click();
  await expect(admin.getByRole('button', { name: 'Discard' })).toHaveCount(0);
  expect(await place.db('RestaurantSchedule').findOne({ day: 'Tuesday' }).lean()).toMatchObject({ isOpen: true, openTime: '12:00', closeTime: '01:30' });
  for (const input of await admin.getByRole('switch', { checked: true }).all().then((all) => all.reverse())) await input.press('Space');
  await admin.getByRole('button', { name: 'Save hours' }).click();
  await expect(admin.getByRole('alert')).toContainText('At least one day must be open');
  expect(await place.db('RestaurantSchedule').countDocuments({ isOpen: true })).toBe(5);
});

test('a meal plan is paused, resumed, changed and cancelled with a reason', async ({ place }) => {
  await place.db('Subscription').create({ user: place.people.rider.id, customerName: 'Hamza Raza', phone: '03001234567', duration: '1 Month', status: 'ACTIVE', remainingDays: 18, totalPrice: 18200, paymentStatus: 'PAID', deliveryDays: ['Monday', 'Friday'], deliveryTime: '20:00', endDate: new Date(Date.now() + 18 * DAY) });
  const plan = () => place.db('Subscription').findOne().lean();
  const admin = await place.signIn('admin', PHONE);
  admin.on('dialog', (dialog) => dialog.accept());
  await admin.goto('/admin/subscriptions');
  await expect(item(admin, 'Hamza Raza')).toContainText('8:00 PM');
  await fits(admin, 'meal plans');
  const open = async (filter) => { await admin.getByRole('button', { name: filter }).click(); await admin.getByRole('button', { name: 'Open the plan of Hamza Raza' }).click(); };
  const dialog = admin.getByRole('dialog');
  await open(/^Active/);
  await expect(dialog).toContainText('Mon, Fri');
  await dialog.getByRole('button', { name: 'Pause' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await plan()).status).toBe('PAUSED');
  await open(/^Paused/);
  await dialog.getByRole('button', { name: 'Resume' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await plan()).status).toBe('ACTIVE');
  await open(/^Active/);
  await dialog.getByRole('button', { name: 'Change' }).click();
  await dialog.getByRole('button', { name: 'Wednesday' }).click();
  await dialog.getByLabel('Meals a day').fill('2');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await plan()).toMatchObject({ mealsPerDay: 2, deliveryDays: ['Monday', 'Wednesday', 'Friday'], remainingDays: 18 });
  await open(/^Active/);
  await dialog.getByRole('button', { name: 'Cancel plan' }).click();
  await dialog.getByLabel('Reason').fill('Moved away');
  await dialog.getByRole('button', { name: 'Cancel the plan' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await plan()).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Moved away' });
});

test('a person is added to the staff, changed and removed', async ({ place }) => {
  const admin = await place.signIn('admin', PHONE);
  admin.on('dialog', (dialog) => dialog.accept());
  await admin.goto('/admin/staff');
  await admin.getByRole('button', { name: 'Add staff' }).click();
  const form = admin.getByRole('dialog');
  await form.getByLabel('Full name').fill('Nadia Khan');
  await form.getByLabel(/^Email/).fill('nadia@example.test');
  await form.getByLabel(/^Phone/).fill('03001234567');
  await form.getByLabel('Role').selectOption('Waiter');
  await form.locator('button[type=submit]').click();
  await expect(form).toHaveCount(0);
  await expect(admin.getByRole('button', { name: 'View profile of Nadia Khan' })).toBeVisible();
  await fits(admin, 'staff');
  await admin.getByRole('button', { name: 'Edit Nadia Khan' }).click();
  await form.getByLabel(/^Phone/).fill('03007654321');
  await form.locator('button[type=submit]').click();
  await expect(form).toHaveCount(0);
  expect((await place.db('Staff').findOne({ email: 'nadia@example.test' }).lean()).phone).toBe('03007654321');
  await admin.getByRole('button', { name: 'View profile of Nadia Khan' }).click();
  await admin.getByRole('button', { name: 'Remove from the staff' }).click();
  await form.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(admin.getByRole('button', { name: 'View profile of Nadia Khan' })).toHaveCount(0);
});

test('a new deal starts on the business day of the restaurant, not on the day of the device', async ({ place }) => {
  const today = (await place.api(null, 'GET', '/api/settings')).businessDate;
  const admin = await place.signIn('admin');
  await admin.clock.setFixedTime(Date.now() + 2 * DAY);
  await admin.goto('/admin/deals');
  await expect(admin.getByLabel('Start', { exact: true })).toHaveValue(today);
  await admin.getByLabel('Title').fill('Night deal');
  await admin.getByLabel('Discount', { exact: true }).fill('10');
  await admin.getByRole('button', { name: 'Start this deal' }).click();
  await expect(item(admin, 'Night deal')).toContainText('Running');
  expect((await place.db('Deal').findOne().lean()).startDate.toISOString().slice(0, 10)).toBe(today);
});

test('an order, the feedback and the sales of a week can be read on a phone', async ({ place }) => {
  const today = (await place.api(null, 'GET', '/api/settings')).businessDate;
  const at = new Date(Date.parse(`${today}T08:00:00Z`) - DAY); // 13:00 in Karachi, yesterday
  const items = [{ name: 'Special Beef Nihari with Bone Marrow', qty: 2, price: 600, image: '/k.png', product: place.karahi._id, status: 'served', variantName: 'Family size', notes: 'no onions', selectedOptions: [] }];
  const order = await place.db('Order').collection.insertOne({ orderNumber: 'T-1', source: 'counter', orderType: 'dine-in', tableLabel: '4', orderItems: items, itemsPrice: 1200, taxPrice: 0, shippingPrice: 0, totalPrice: 1200, refundedAmount: 0, status: 'DELIVERED', paymentMethod: 'Cash', paymentStatus: 'verified', isPaid: true, paidAmount: 1200, paidAt: at, createdAt: at, updatedAt: at, statusHistory: [] });
  await place.db('Payment').collection.insertOne({ order: order.insertedId, method: 'cash', amount: 1200, tax: 0, status: 'verified', live: true, part: 1, paidAt: at, refundedAmount: 0, refunds: [], createdAt: at });
  const admin = await place.signIn('admin', PHONE);
  await admin.goto('/admin/orders/T-1');
  const row = admin.getByRole('row', { name: /Nihari/ });
  await expect(row).toContainText('Family size');
  const price = await row.getByRole('cell').last().boundingBox();
  expect(price.x + price.width, 'the price is on the screen').toBeLessThanOrEqual(PHONE.viewport.width);

  await admin.goto('/admin/feedback');
  await expect(admin.getByRole('button', { name: 'Archive' })).toBeAttached();
  // The page scrolls inside #main, so that must fit too.
  expect(await admin.evaluate(() => { const main = document.getElementById('main'); return main.scrollWidth - main.clientWidth; }), 'feedback fits the screen').toBeLessThanOrEqual(0);

  await admin.goto('/admin/finance');
  await expect(admin.getByText('1.2k', { exact: true })).toBeVisible();
});

test('a slow answer does not close the booking that is being written', async ({ place }) => {
  await place.api(await place.token('manager'), 'POST', '/api/tables', { number: '7', seats: 4 });
  const startsAt = new Date(Date.now() + 3 * DAY);
  const booking = await place.db('Reservation').create({ source: 'staff', guestName: 'Sana', phone: '03001234567', reservationDate: startsAt, reservationTime: '19:00', numberOfGuests: 2, startsAt, endsAt: new Date(startsAt.getTime() + 7_200_000) });
  const cashier = await place.signIn('cashier');
  let answer;
  const held = new Promise((resolve) => { answer = resolve; });
  await cashier.route('**/api/reservations/*/status', async (route) => { await held; await route.continue(); });
  await cashier.goto('/admin/reservations');
  await cashier.getByRole('button', { name: /^Confirm reservation/ }).click();
  await cashier.getByRole('button', { name: 'Book a table' }).click();
  await cashier.getByRole('dialog').getByLabel('Guest name').fill('Hina');
  answer();
  await expect(cashier.getByText('Confirmed: Sana')).toBeVisible();
  await expect(cashier.getByRole('dialog').getByLabel('Guest name')).toHaveValue('Hina');
  expect((await place.db('Reservation').findById(booking._id).lean()).status).toBe('Confirmed');
});
