const { test, expect } = require('../restaurant');

test.describe('Roles', () => {
  const PAGES = { '/': 'admin', '/users': 'admin', '/settings': 'admin', '/activity': 'manager', '/reports': 'manager', '/stock': 'manager' };

  test('each role reaches only its own pages', async ({ place }) => {
    for (const role of ['cashier', 'manager']) {
      const page = await place.signIn(role);
      await expect(page).toHaveURL(/\/admin\/orders/);
      for (const [path, needs] of Object.entries(PAGES)) {
        await page.goto(`/admin${path}`);
        if (needs === 'admin' || role === 'cashier') await expect(page, `${role} ${path}`).toHaveURL(/\/admin\/orders/);
        else await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      }
    }
  });

  test('the wrong app, the wrong password and a signed-out visitor are refused', async ({ place }) => {
    const page = await place.visit();
    await page.goto('/admin/staff');
    await expect(page).toHaveURL(/\/admin\/login/);
    for (const [email, password] of [[place.people.chef.email, 'right-password'], [place.people.admin.email, 'wrong-password']]) {
      await page.getByLabel(/^Email/).fill(email);
      await page.getByLabel(/^Password/).fill(password);
      await page.locator('button[type=submit]').click();
      await expect(page.getByRole('alert').first()).toBeVisible();
      await expect(page).toHaveURL(/login/);
      await page.reload();
    }
  });

  test('a disabled employee is out at once', async ({ place }) => {
    const chef = await place.signIn('chef');
    await place.db('User').updateOne({ _id: place.people.chef.id }, { isActive: false });
    await chef.goto('/chef/orders');
    await expect(chef).toHaveURL(/login/);
  });

  test('the owner sees who changed what', async ({ place }) => {
    const order = await place.buy(await place.customer());
    await place.api(await place.token('manager'), 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Guest called' });
    const admin = await place.signIn('admin');
    await admin.goto('/admin/activity');
    await expect(admin.getByText(new RegExp(order.orderNumber)).first()).toBeVisible();
    await expect(admin.getByText(/manager/i).first()).toBeVisible();
  });
});

test.describe('Counter and cash shifts', () => {
  test('a cash sale from the opened drawer to an approved difference', async ({ place }) => {
    const cashier = await place.signIn('cashier');
    await cashier.goto('/admin/counter');
    await expect(cashier.getByText('You have no open cash shift')).toBeVisible();
    await cashier.goto('/admin/shifts');
    await cashier.getByRole('button', { name: 'Open my shift' }).click();
    await cashier.locator('#shift-amount').fill('1000');
    await cashier.getByRole('button', { name: 'Open shift' }).click();
    await expect(cashier.getByRole('button', { name: 'Count and close' })).toBeVisible();

    await cashier.goto('/admin/counter');
    await cashier.getByRole('region', { name: 'Menu' }).getByRole('button', { name: /Karahi/ }).click();
    await cashier.getByRole('button', { name: 'One more Karahi' }).click();
    await cashier.getByRole('button', { name: 'Pay now' }).click();
    await cashier.getByLabel(/Cash from the guest/).fill('900'); // too little
    await cashier.getByRole('button', { name: 'Record payment' }).click();
    expect(await place.db('Order').countDocuments()).toBe(0);
    await cashier.getByLabel(/Cash from the guest/).fill('1500');
    await expect(cashier.getByText('Give back Rs. 500')).toBeVisible();
    await cashier.getByRole('button', { name: 'Record payment' }).click();
    const receipt = cashier.waitForEvent('popup');
    await cashier.getByRole('button', { name: 'Open receipt', exact: true }).click();
    await (await receipt).close();
    await cashier.getByRole('button', { name: 'Next order' }).click();
    const order = await place.lastOrder();
    expect([order.totalPrice, order.isPaid]).toEqual([1000, true]);

    await cashier.goto('/admin/shifts');
    await cashier.getByRole('button', { name: 'Count and close' }).click();
    await cashier.locator('#shift-amount').fill('1950'); // 2000 expected
    await cashier.getByRole('button', { name: 'Close shift' }).click();
    await cashier.locator('#shift-reason').fill('Gave wrong change');
    await cashier.getByRole('button', { name: 'Send for approval' }).click();
    await expect(cashier.getByText('Waiting for someone else to approve')).toBeVisible();

    const manager = await place.signIn('manager');
    await manager.goto('/admin/shifts');
    await expect(manager.getByText(/Rs\. 50 missing: Gave wrong change/)).toBeVisible();
    await manager.getByRole('button', { name: 'Approve', exact: true }).click();
    await manager.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
    await expect.poll(async () => (await place.db('CashShift').findOne().lean()).status).toBe('closed');
  });

  test('a table can eat first and pay later', async ({ place }) => {
    await place.db('Product').updateOne({ _id: place.karahi._id }, { hasVariants: true, variants: [{ name: 'Half', price: 500 }, { name: 'Full', price: 900 }] });
    place.clearMenuCache();
    await place.api(await place.token('cashier'), 'POST', '/api/shifts', { openingFloat: 0 });
    const cashier = await place.signIn('cashier');
    await cashier.goto('/admin/counter');
    await cashier.getByRole('group', { name: 'Order type' }).getByRole('button').nth(1).click();
    await cashier.getByLabel('Table').fill('4');
    await cashier.getByRole('region', { name: 'Menu' }).getByRole('button', { name: /Karahi/ }).click();
    await cashier.getByRole('dialog').getByRole('button', { name: /Full/ }).click();
    await cashier.getByRole('button', { name: 'Pay later' }).click();
    await cashier.getByRole('button', { name: 'Next order' }).click();
    const order = await place.lastOrder();
    expect([order.totalPrice, order.isPaid, order.tableLabel]).toEqual([900, false, '4']);
    await cashier.getByRole('button', { name: 'Take payment' }).click();
    await cashier.getByLabel(/Cash from the guest/).fill('900');
    await cashier.getByRole('button', { name: 'Record payment' }).click();
    await expect.poll(async () => (await place.order(order)).isPaid).toBe(true);
  });
});
