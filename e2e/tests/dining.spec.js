// Tables, takeaway, choices, tax by way to pay, menus and bookings, through
// the real screens.
const { test, expect } = require('../restaurant');

const TOPPINGS = [
  { name: 'Crust', type: 'single', required: true, options: [{ name: 'Thin', price: 0 }, { name: 'Stuffed', price: 150 }] },
  { name: 'Toppings', type: 'multiple', required: false, options: [{ name: 'Olives', price: 50 }, { name: 'Mushroom', price: 60, isAvailable: false }] },
];
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

test.describe('Dine-in', () => {
  test('a slow old answer does not hide a table that was just added', async ({ place }) => {
    const manager = await place.signIn('manager');
    let first = true; let release; const held = new Promise((resolve) => { release = resolve; });
    await manager.route('**/api/tables', async (route) => {
      if (route.request().method() !== 'GET' || !first) return route.continue();
      first = false;
      const response = await route.fetch(); // "no tables yet"
      await held;
      return route.fulfill({ response });
    });
    await manager.goto('/admin/tables');
    await manager.getByRole('button', { name: 'Add table' }).click();
    const form = manager.getByRole('dialog');
    await form.getByLabel('Table number or name').fill('T1');
    await form.getByRole('button', { name: 'Add table' }).click();
    const table = manager.getByRole('button', { name: /^T1/ });
    await expect(table).toBeVisible();
    const late = manager.waitForResponse((res) => res.url().endsWith('/api/tables') && res.request().method() === 'GET');
    release();
    await late;
    await manager.waitForTimeout(500);
    await expect(table).toBeVisible();
  });

  test('a table from two rounds of dishes to an empty table', async ({ place }) => {
    const pizza = await place.dish({ name: 'Pizza', price: 900, code: 'P1', variationGroups: TOPPINGS });
    const manager = await place.signIn('manager');
    await manager.goto('/admin/tables');
    await manager.getByRole('button', { name: 'Add table' }).click();
    const form = manager.getByRole('dialog');
    await form.getByLabel('Table number or name').fill('T1');
    await form.getByRole('button', { name: 'Add table' }).click();
    await expect(manager.getByRole('button', { name: /^T1/ })).toContainText('Free');

    const cashier = await place.signIn('cashier');
    await cashier.goto('/admin/tables');
    await cashier.getByRole('button', { name: /^T1/ }).click();
    // The code and Enter are enough to choose a dish.
    await cashier.getByLabel('Search dishes').fill('p1');
    await cashier.getByLabel('Search dishes').press('Enter');
    const choice = cashier.getByRole('dialog');
    await expect(choice.getByRole('button', { name: 'Add to order' })).toBeDisabled();
    await expect(choice.getByRole('button', { name: /Mushroom/ })).toBeDisabled();
    await choice.getByRole('button', { name: /Stuffed/ }).click();
    await choice.getByRole('button', { name: /Olives/ }).click();
    await choice.getByRole('button', { name: 'Add to order' }).click();
    await expect(cashier.getByRole('region', { name: 'New dishes' })).toContainText('Rs. 1,100');
    await cashier.getByLabel('Guests (optional)').fill('3');
    await cashier.getByRole('button', { name: 'Send to kitchen' }).click();
    const bill = cashier.getByRole('article', { name: /^Bill/ });
    await expect(bill).toContainText('Stuffed, Olives');

    const chef = await place.signIn('chef');
    await expect(chef.getByRole('alert').getByText(/New order/)).toBeVisible();
    await chef.getByRole('button', { name: 'Seen' }).click();
    await expect(chef.getByRole('button', { name: 'Seen' })).toHaveCount(0);

    await cashier.getByRole('button', { name: /^Karahi/ }).click();
    await cashier.getByRole('button', { name: 'Send to kitchen' }).click();
    await expect(bill).toContainText('Rs. 1,600');
    await expect(chef.getByText(/More dishes for/)).toBeVisible({ timeout: 15000 });

    const order = await place.lastOrder();
    expect([order.guests, order.rounds.length, order.orderItems[0].price, String(order.orderItems[0].product)]).toEqual([3, 2, 1100, String(pizza._id)]);
    await place.api(await place.token('chef'), 'PUT', `/api/orders/${order._id}/ready`);
    await cashier.getByRole('button', { name: 'Ready dishes served' }).click();
    await expect(bill.getByText('Served')).toHaveCount(2);

    await place.api(await place.token('cashier'), 'POST', '/api/shifts', { openingFloat: 0 });
    await bill.getByRole('button', { name: 'Take payment' }).click();
    const pay = cashier.getByRole('dialog');
    await pay.getByLabel('Cash from the guest (Rs.)').fill('2000');
    await pay.getByRole('button', { name: 'Record payment' }).click();
    await expect(cashier.getByText('Give back Rs. 400')).toBeVisible();
    await cashier.getByRole('button', { name: 'Done' }).click();
    await bill.getByRole('button', { name: 'Guests have left' }).click();
    await expect(cashier.getByText('No open bill.')).toBeVisible();
    await cashier.getByRole('button', { name: 'All tables' }).click();
    await expect(cashier.getByRole('button', { name: /^T1/ })).toContainText('Free');
  });

  test('the kitchen keeps cooking when two bills are joined', async ({ place }) => {
    const token = await place.token('manager');
    const bills = [];
    for (const number of ['1', '2']) {
      const table = await place.api(token, 'POST', '/api/tables', { number, seats: 4 });
      bills.push((await place.api(token, 'POST', `/api/tables/${table._id}/orders`, { orderItems: [{ product: place.karahi._id, qty: 1 }] })).order);
    }
    const chef = await place.signIn('chef');
    await expect(chef.getByText(/2 new orders/)).toBeVisible();
    await place.api(token, 'POST', `/api/tables/bills/${bills[0]._id}/join`, { orderId: bills[1]._id });
    await chef.getByRole('link', { name: /Alerts/ }).first().click();
    await expect(chef.getByText(/Keep cooking its dishes/)).toBeVisible({ timeout: 15000 });
    await expect(chef.getByText(/Stop work/)).toHaveCount(0);
  });

  test('a manager splits, moves and joins bills and takes a dish off; a cashier may not', async ({ place }) => {
    const manager = await place.signIn('manager');
    const token = await place.token('manager');
    const [one] = [await place.api(token, 'POST', '/api/tables', { number: '1', seats: 4 }), await place.api(token, 'POST', '/api/tables', { number: '2', seats: 4 })];
    await place.api(token, 'POST', `/api/tables/${one._id}/orders`, { orderItems: [{ product: place.karahi._id, qty: 3 }] });

    const cashier = await place.signIn('cashier');
    await cashier.goto(`/admin/tables?table=${one._id}`);
    await expect(cashier.getByRole('button', { name: 'Split dishes' })).toBeVisible();
    await expect(cashier.getByRole('button', { name: /Take Karahi off/ })).toHaveCount(0);

    await manager.goto(`/admin/tables?table=${one._id}`);
    const bills = manager.getByRole('article', { name: /^Bill/ });
    await manager.getByRole('button', { name: 'Split dishes' }).click();
    await manager.getByRole('dialog').getByLabel(/Karahi/).fill('1');
    await manager.getByRole('button', { name: 'Make a new bill' }).click();
    await expect(bills).toHaveCount(2);

    await bills.nth(1).getByRole('button', { name: 'Move' }).click();
    await manager.getByRole('dialog').getByRole('button', { name: /^2/ }).click();
    await expect(bills).toHaveCount(1);

    await bills.getByRole('button', { name: 'Join' }).click();
    await manager.getByRole('dialog').getByRole('button', { name: /^Table 2/ }).click();
    await expect(manager.getByText('No open bill.')).toBeVisible();

    await manager.getByRole('button', { name: 'All tables' }).click();
    await manager.getByRole('button', { name: /^2/ }).click();
    await expect(bills).toContainText('Rs. 1,500');
    await manager.getByRole('button', { name: 'Take Karahi off the bill' }).last().click();
    await manager.getByRole('dialog').getByLabel('Reason').fill('Ordered by mistake');
    await manager.getByRole('button', { name: 'Take it off' }).click();
    await expect(bills).not.toContainText('Rs. 1,500');
  });
});

test('takeaway orders from the app and the counter are cooked, paid and handed over on one page', async ({ place }) => {
  await place.buy(await place.customer(), { pickup: true });
  const manager = await place.signIn('manager');
  await place.api(await place.token('manager'), 'POST', '/api/shifts', { openingFloat: 0 });
  await manager.goto('/admin/takeaway');
  const card = manager.getByRole('article', { name: /^Order/ });
  await expect(manager.getByRole('region', { name: 'New' }).getByRole('article')).toHaveCount(1);
  await card.getByRole('button', { name: /Accept|Start cooking/ }).click();
  const order = await place.lastOrder();
  await place.api(await place.token('chef'), 'PUT', `/api/orders/${order._id}/ready`);
  await expect(manager.getByRole('region', { name: 'Ready to collect' }).getByRole('article')).toHaveCount(1, { timeout: 35000 });
  await card.getByRole('button', { name: 'Take payment' }).click();
  await manager.getByLabel('Cash from the guest (Rs.)').fill('500');
  await manager.getByRole('button', { name: 'Record payment' }).click();
  await manager.getByRole('button', { name: 'Done' }).click();
  await card.getByRole('button', { name: 'Hand over' }).click();
  await expect(manager.getByRole('region', { name: 'Collected today' })).toContainText(order.orderNumber);
});

test('the owner sets tax by way to pay, and the counter and the app charge it', async ({ place }) => {
  await place.db('PaymentConfig').create({ easypaisaNumber: '03451234567' });
  const admin = await place.signIn('admin');
  await admin.goto('/admin/settings');
  await admin.getByRole('button', { name: 'Enter tax rates' }).click();
  for (const [way, rate] of [['Cash', 20], ['EasyPaisa', 10], ['JazzCash', 10], ['Bank transfer', 10]]) await admin.getByLabel(`${way} (%)`, { exact: true }).fill(String(rate));
  await admin.getByRole('button', { name: 'Save tax rates' }).click();
  await expect(admin.getByLabel('Tax today')).toContainText('20%');
  await admin.getByLabel('Restaurant name').fill('Lahore Grill');
  await admin.getByRole('button', { name: 'Save settings' }).click();
  await expect(admin.getByText('Settings saved')).toBeVisible();

  const cashier = await place.signIn('cashier');
  await place.api(await place.token('cashier'), 'POST', '/api/shifts', { openingFloat: 0 });
  await cashier.goto('/admin/counter');
  await cashier.getByRole('button', { name: /^Karahi/ }).click();
  await expect(cashier.getByText('If paid by EasyPaisa')).toBeVisible();
  await cashier.getByRole('button', { name: 'Pay now' }).click();
  await cashier.getByRole('button', { name: 'Split the bill' }).click();
  const part = (n) => cashier.getByRole('group', { name: `Payment ${n}` });
  await part(1).getByLabel('Amount (Rs.)').fill('300');
  // 250 of the dishes and their 50 are paid in cash; 250 and 25 are left.
  await part(2).getByRole('button', { name: /Use the rest, Rs. 275/ }).click();
  await part(2).getByLabel('Payment reference').fill('TX-1234');
  await part(2).getByRole('checkbox').check();
  await cashier.getByRole('button', { name: 'Record payments' }).click();
  await expect(cashier.getByText(/^Paid\. Receipt/)).toBeVisible();
  const sale = await place.lastOrder();
  expect([sale.totalPrice, sale.taxPrice, sale.isPaid]).toEqual([575, 75, true]);

  const online = await place.buy(await place.customer(), { pickup: true, pay: 'EasyPaisa', reference: 'TX-9999' });
  expect([online.totalPrice, online.taxPrice]).toEqual([550, 50]);
});

test('a dish gets choices and a menu with hours, and guests order accordingly', async ({ place }) => {
  const admin = await place.signIn('admin');
  await admin.goto('/admin/menu');
  await admin.getByRole('button', { name: 'Edit Karahi' }).click();
  const form = admin.getByRole('dialog');
  await form.getByLabel('Image URL').fill('https://pictures.test/karahi.png');
  await form.getByRole('button', { name: 'Add a group of choices' }).click();
  await form.getByLabel('Name of group 1').fill('Extras');
  await form.getByLabel('How many of group 1').selectOption('multiple');
  await form.getByLabel('Choice 1 of group 1', { exact: true }).fill('Raita');
  await form.getByLabel(/Extra price of choice 1/).fill('80');
  await form.getByRole('button', { name: 'Save dish' }).click();
  await expect(form).toHaveCount(0);

  const guest = await place.customer();
  await guest.goto(`/menu/${place.karahi._id}`);
  await guest.getByRole('button', { name: /Add to cart/ }).click();
  await guest.getByLabel(/Raita/).check();
  await guest.getByRole('button', { name: /Add to cart/ }).click();
  await guest.goto('/cart');
  await expect(guest.getByRole('button', { name: 'Remove Karahi from cart' })).toHaveCount(2); // with and without
  await expect(guest.getByText('Rs. 580', { exact: true })).toBeVisible();

  // A menu for the weekday that is not today.
  await admin.getByRole('button', { name: 'Menus with hours' }).click();
  await admin.getByRole('button', { name: 'Add a menu' }).click();
  await admin.getByLabel('Name of the menu').fill('Later');
  const far = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][(new Date().getDay() + 3) % 7];
  await admin.getByLabel(far).check();
  await admin.getByRole('dialog').getByLabel('Karahi').check();
  await admin.getByRole('button', { name: 'Save menu' }).click();
  await expect(admin.getByText('Not now')).toBeVisible();
  await guest.goto(`/menu/${place.karahi._id}`);
  await expect(guest.getByRole('button', { name: /Served Later/ })).toBeDisabled();
});

test('a guest books a table, staff seat them, and a full time cannot be booked', async ({ place }) => {
  await place.db('PaymentConfig').create({ easypaisaNumber: '03451234567' });
  const token = await place.token('manager');
  await place.api(token, 'POST', '/api/tables', { number: '7', seats: 4 });
  const day = inDays(3);
  const guest = await place.customer();
  await guest.goto('/reservation');
  await guest.locator('input[type=date]').fill(day);
  await expect(guest.getByText('A table is free at this time.')).toBeVisible();
  await guest.getByRole('button', { name: 'Continue' }).click();
  await guest.getByPlaceholder('03xx-xxxxxxx').fill('03001234567');
  await expect(guest.getByText('Advance (Rs. 1,000)')).toBeVisible();
  await guest.getByLabel('Transaction reference').fill('ADV-1');
  await guest.getByRole('button', { name: 'Book the table' }).click();
  await expect(guest.getByText('Booking requested')).toBeVisible();
  await expect(guest.getByText('Table 7')).toBeVisible();

  const cashier = await place.signIn('cashier');
  await cashier.goto('/admin/reservations');
  await cashier.getByRole('button', { name: /^Confirm reservation/ }).click();
  await expect(cashier.getByRole('button', { name: 'Guests are here' })).toBeVisible();

  await cashier.getByRole('button', { name: 'Book a table' }).click();
  const form = cashier.getByRole('dialog');
  await form.getByLabel('Guest name').fill('Hina');
  await form.getByLabel('Phone').fill('0321-5555555');
  await form.getByLabel('Date').fill(day);
  await form.getByLabel('Time').fill('19:30');
  await expect(form.getByText(/No table for 2 is free/)).toBeVisible();
  await form.getByLabel('Time').fill('21:30');
  await expect(form.getByText('This time is free.')).toBeVisible();
  await form.getByRole('button', { name: 'Book the table' }).click();
  await expect(cashier.getByRole('heading', { name: 'Hina' })).toBeVisible();

  await guest.getByRole('button', { name: 'Cancel booking' }).click();
  await guest.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(guest.getByText('Cancelled', { exact: true })).toBeVisible();
});
