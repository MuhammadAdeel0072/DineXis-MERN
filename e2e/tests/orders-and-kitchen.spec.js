const { test, expect } = require('../restaurant');

test.describe('Order lifecycle', () => {
  test('a delivery order goes from the menu to the door, live on every screen', async ({ place }) => {
    const chef = await place.signIn('chef');
    await chef.goto('/chef/orders');
    await expect(chef.getByText('All caught up')).toBeVisible();
    const customer = await place.customer();
    const order = await place.buy(customer, { note: 'Nut allergy' });
    expect(order.status).toBe('PENDING');
    expect(order.totalPrice).toBe(500); // above the free delivery limit
    await expect(customer.getByRole('main').getByText(order.orderNumber)).toBeVisible();

    // The kitchen hears about it without reloading, and sees no address.
    await expect(chef.getByRole('heading', { name: order.orderNumber })).toBeVisible();
    await expect(chef.getByText('Nut allergy')).toBeVisible();
    await expect(chef.getByText('House 7')).toHaveCount(0);
    await chef.getByRole('button', { name: 'Start Cooking' }).click();
    await chef.getByRole('button', { name: 'Mark ready', exact: true }).click();
    await chef.getByRole('button', { name: 'Yes, ready' }).click();
    await expect(chef.getByText('All caught up')).toBeVisible();
    await expect.poll(async () => (await place.order(order)).status).toBe('READY_FOR_DELIVERY');

    const rider = await place.signIn('rider');
    await rider.goto(`/rider/orders/${order._id}`);
    for (const name of ['Accept this order', 'Accept assignment', /Picked up/, 'I have arrived']) await rider.getByRole('button', { name }).click();
    await rider.getByRole('button', { name: 'Collect Rs. 500' }).click();
    await rider.getByRole('button', { name: 'Yes, cash collected' }).click();
    await rider.getByRole('button', { name: 'Mark delivered' }).click();
    await rider.getByRole('button', { name: 'Yes, delivered' }).click();
    await expect.poll(async () => (await place.order(order)).status).toBe('DELIVERED');
    expect((await place.order(order)).isPaid).toBe(true);

    await customer.goto('/order-history');
    await expect(customer.getByRole('main').getByText(order.orderNumber)).toBeVisible();
  });

  test('checkout explains wrong details and charges the delivery fee it shows', async ({ place }) => {
    const chai = await place.dish({ name: 'Chai', price: 30 });
    const page = await place.customer();
    await page.goto(`/menu/${chai._id}`);
    await page.getByRole('button', { name: /Add to cart/ }).click();
    await page.goto('/checkout');
    await page.getByLabel('Phone Number').fill('');
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await expect(page.getByRole('alert')).toContainText('both required');
    await page.getByLabel('Phone Number').fill('12345');
    await page.getByLabel('Complete Address').fill('House 7');
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await expect(page.getByRole('alert')).toContainText('valid 11-digit');
    await page.getByLabel('Phone Number').fill('03001112222');
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await page.getByRole('button', { name: /Review/ }).click();
    await expect(page.getByText('Rs. 35', { exact: true })).toBeVisible(); // 30 and the fee of 5
    await page.getByRole('button', { name: /^Place order/ }).click();
    await expect(page).toHaveURL(/\/order-success\?id=/);
    expect((await place.lastOrder()).totalPrice).toBe(35);
  });

  test('a profile that loads late does not wipe what was typed', async ({ place }) => {
    const page = await place.customer();
    await page.goto(`/menu/${place.karahi._id}`);
    await page.getByRole('button', { name: /Add to cart/ }).click();
    let release;
    const held = new Promise((r) => { release = r; });
    await page.route('**/api/auth/profile', async (route) => { await held; await route.continue(); });
    await page.goto('/checkout');
    await page.getByLabel('Phone Number').fill('03001112222');
    const answered = page.waitForResponse('**/api/auth/profile');
    release();
    await answered;
    await page.waitForTimeout(500);
    await expect(page.getByLabel('Phone Number')).toHaveValue('03001112222');
  });

  test('a basket survives a reload and signing in, and an old one does not return', async ({ place }) => {
    const guest = await place.visit();
    await guest.goto(`/menu/${place.karahi._id}`);
    await guest.getByRole('button', { name: /Add to cart/ }).click();
    await guest.reload();
    await place.enter(guest, 'customer');
    await guest.goto('/cart');
    await expect(guest.getByText('Karahi').first()).toBeVisible();
    await expect.poll(async () => (await place.db('Cart').findOne().lean())?.items.length).toBe(1);
    await guest.reload();
    await expect(guest.getByRole('group', { name: 'Quantity of Karahi' })).toHaveText('1');
    await guest.getByRole('button', { name: /Remove Karahi/ }).click();
    await guest.reload();
    await expect(guest.getByText('Your cart is empty')).toBeVisible();
    await guest.waitForLoadState('networkidle');
    await expect(guest.getByText('Your cart is empty')).toBeVisible();
  });

  test('a customer can cancel before cooking, and staff must give a reason', async ({ place }) => {
    const customer = await place.customer();
    const first = await place.buy(customer);
    await customer.goto('/orders');
    await customer.getByRole('button', { name: 'Cancel', exact: true }).click();
    await customer.getByRole('button', { name: /cancel/i }).last().click();
    await expect.poll(async () => (await place.order(first)).status).toBe('CANCELLED');

    const second = await place.buy(customer);
    const manager = await place.signIn('manager');
    await manager.goto('/admin/orders?view=list');
    await manager.getByRole('row', { name: new RegExp(second.orderNumber) }).getByRole('button', { name: 'Cancel' }).click();
    const dialog = manager.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Cancel order' })).toBeDisabled();
    await dialog.getByLabel('Reason').fill('Guest called');
    await dialog.getByRole('button', { name: 'Cancel order' }).click();
    await expect.poll(async () => (await place.order(second)).status).toBe('CANCELLED');
    await customer.goto('/orders');
    await expect(customer.getByText('No active orders')).toBeVisible();
  });

  test('a pickup order is handed over at the counter', async ({ place }) => {
    const order = await place.cooked(await place.customer(), { pickup: true });
    expect(order.orderType).toBe('pickup');
    const cashier = await place.signIn('cashier');
    await place.api(await place.token('cashier'), 'POST', '/api/shifts', { openingFloat: 0 });
    await cashier.goto('/admin/counter');
    await cashier.getByRole('button', { name: 'Take payment' }).click();
    await cashier.getByLabel(/Cash from the guest/).fill('1000');
    await expect(cashier.getByText('Give back Rs. 500')).toBeVisible();
    await cashier.getByRole('button', { name: 'Record payment' }).click();
    await cashier.getByRole('button', { name: 'Next order' }).click();
    await cashier.getByRole('button', { name: 'Hand over' }).click();
    await expect.poll(async () => (await place.order(order)).status).toBe('DELIVERED');
  });
});

test.describe('Kitchen', () => {
  test('dishes are ticked off one by one', async ({ place }) => {
    const naan = await place.dish({ name: 'Naan', price: 40 });
    const customer = await place.customer();
    await customer.goto(`/menu/${naan._id}`);
    await customer.getByRole('button', { name: /Add to cart/ }).click();
    const order = await place.buy(customer);
    expect(order.orderItems).toHaveLength(2);
    const chef = await place.signIn('chef');
    await chef.goto('/chef/orders');
    await chef.getByRole('button', { name: 'Start Cooking' }).click();
    await expect(chef.getByRole('button', { name: 'Mark ready', exact: true })).toBeVisible();
    await chef.getByRole('button', { name: /^Naan: pending/ }).click();
    await expect(chef.getByRole('button', { name: /^Naan: ready/ })).toBeVisible();
    await expect(chef.getByRole('button', { name: /^Karahi: pending/ })).toBeVisible();
  });

  test('a dish the kitchen marks sold out cannot be ordered', async ({ place }) => {
    const chef = await place.signIn('chef');
    await chef.goto('/chef/availability');
    await chef.getByRole('listitem', { name: 'Karahi' }).locator('label').click();
    await expect(chef.getByRole('switch', { name: 'Karahi is for sale' })).not.toBeChecked();
    await expect(chef.getByText('Karahi is sold out')).toBeVisible();
    const customer = await place.customer();
    await customer.goto(`/menu/${place.karahi._id}`);
    await expect(customer.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  });

  test('a failed load says so and can be retried', async ({ place }) => {
    const chef = await place.signIn('chef');
    let broken = true;
    await chef.route('**/api/chef/**', (route) => (broken ? route.abort() : route.continue()));
    await chef.route('**/api/orders**', (route) => (broken ? route.abort() : route.continue()));
    await chef.goto('/chef/orders');
    await expect(chef.getByRole('alert')).toBeVisible();
    broken = false;
    await chef.getByRole('button', { name: 'Try again' }).click();
    await expect(chef.getByText('All caught up')).toBeVisible();
  });

  test('an order is opened, cooked and offered to the riders with a note', async ({ place }) => {
    const order = await place.buy(await place.customer(), { note: 'Nut allergy' });
    const chef = await place.signIn('chef');
    await chef.goto('/chef/orders');
    await chef.getByRole('button', { name: 'Seen' }).click();
    await chef.getByRole('link', { name: order.orderNumber }).click();
    await expect(chef.getByText('Customer note: Nut allergy')).toBeVisible();
    await chef.getByRole('button', { name: 'Start cooking' }).click();
    await chef.getByRole('button', { name: 'Mark ready', exact: true }).click();
    // Escape changes nothing and gives the keyboard back to the button.
    await chef.keyboard.press('Escape');
    await expect(chef.getByRole('dialog')).toHaveCount(0);
    await expect(chef.getByRole('button', { name: 'Mark ready', exact: true })).toBeFocused();
    expect((await place.order(order)).status).toBe('PREPARING');
    await chef.keyboard.press('Enter');
    await chef.getByRole('button', { name: 'Yes, ready' }).click();
    await expect(chef.getByRole('heading', { name: 'Waiting to be collected' })).toBeVisible();
    await chef.getByRole('button', { name: 'Offer to riders' }).click();
    await chef.getByLabel(/Note for the rider/).fill('Keep it flat');
    await chef.getByRole('dialog').getByRole('button', { name: 'Offer to riders' }).click();
    await expect(chef.getByText('Nothing is waiting')).toBeVisible();
    expect(await place.order(order)).toMatchObject({ status: 'DISPATCHED', chefFeedback: 'Keep it flat' });
  });

  test('a late order stands out, is an alert, and the screen keeps its settings', async ({ place }) => {
    const order = await place.buy(await place.customer());
    await place.db('Order').collection.updateOne({ orderNumber: order.orderNumber }, { $set: { createdAt: new Date(Date.now() - 45 * 60000) } });
    const chef = await place.signIn('chef');
    await chef.goto('/chef/orders');
    await expect(chef.getByRole('article')).toContainText(/4\d min.*Late/s);
    await chef.getByRole('link', { name: /^Alerts, \d unread/ }).first().click();
    const alert = chef.getByRole('listitem').filter({ hasText: 'is late' });
    await alert.getByRole('link', { name: /^Open/ }).click();
    await expect(chef.getByRole('heading', { name: order.orderNumber })).toBeVisible();
    await chef.goto('/chef/settings');
    for (const label of ['Sound for new orders', 'Dark theme']) await chef.locator('label', { hasText: label }).click();
    await chef.reload();
    await expect(chef.getByRole('switch', { name: 'Sound for new orders' })).not.toBeChecked();
    await expect(chef.locator('html')).toHaveAttribute('data-theme', 'dark');
    await chef.getByRole('button', { name: 'Sign out' }).click();
    await expect(chef.getByRole('heading', { name: 'Kitchen sign in' })).toBeVisible();
  });
});
