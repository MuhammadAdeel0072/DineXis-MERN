const { test, expect } = require('../restaurant');

test.describe('Stock', () => {
  test('counted dishes run out, come back after a cancellation, and keep a history', async ({ place }) => {
    const manager = await place.signIn('manager');
    await manager.goto('/admin/stock?tab=dishes');
    await manager.getByRole('button', { name: 'Count this dish' }).click();
    await manager.getByLabel('How many are there now?').fill('2');
    await manager.getByLabel(/Warn when/).fill('1');
    await manager.getByRole('button', { name: 'Save' }).click();
    await expect.poll(async () => (await place.db('Product').findById(place.karahi._id)).countInStock).toBe(2);

    const customer = await place.customer();
    const order = await place.buy(customer, { qty: 2 });
    await customer.goto(`/menu/${place.karahi._id}`);
    await expect(customer.getByRole('button', { name: 'Sold out' })).toBeDisabled();

    await place.api(await place.token('manager'), 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Guest called' });
    await customer.reload();
    await expect(customer.getByRole('button', { name: /Add to cart/ })).toBeEnabled();

    await manager.reload();
    await manager.getByRole('button', { name: 'Change', exact: true }).click();
    await manager.getByLabel(/What happened/).selectOption({ index: 0 });
    await manager.getByRole('dialog').getByRole('spinbutton').fill('3');
    await manager.getByRole('button', { name: 'Save' }).click(); // no reason yet
    await expect(manager.getByRole('dialog')).toBeVisible();
    await manager.getByLabel('Reason').fill('Morning delivery');
    await manager.getByRole('button', { name: 'Save' }).click();
    await expect(manager.getByRole('dialog')).toHaveCount(0);
    await manager.getByRole('button', { name: 'History' }).click();
    await expect(manager.getByRole('dialog')).toContainText('Morning delivery');
    await expect(manager.getByRole('dialog')).toContainText(order.orderNumber);
  });
});

test.describe('Payments', () => {
  test.beforeEach(({ place }) => place.db('PaymentConfig').create({ easypaisaNumber: '03451234567' }));

  test('a transfer is paid only after staff confirm it, and can be refunded once', async ({ place }) => {
    const customer = await place.customer();
    const order = await place.buy(customer, { pay: 'EasyPaisa', reference: 'TRX-1001' });
    expect(order.isPaid).toBe(false);
    const cashier = await place.signIn('cashier');
    await cashier.goto('/admin/payments');
    await cashier.getByRole('button', { name: 'Received' }).click();
    await cashier.getByRole('dialog').locator('button[type=submit]').click();
    await expect.poll(async () => (await place.order(order)).isPaid).toBe(true);

    const manager = await place.signIn('manager');
    await place.api(await place.token('manager'), 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Guest called' });
    await manager.goto('/admin/payments');
    await manager.getByRole('group', { name: 'Show' }).getByRole('button', { name: /refund|all/i }).last().click();
    await manager.getByRole('button', { name: 'Refund', exact: true }).first().click();
    const dialog = manager.getByRole('dialog');
    await expect(dialog.getByLabel('Amount (Rs.)')).toHaveValue('500'); // everything, unless a part is chosen
    await dialog.getByRole('button', { name: 'A part' }).click();
    await dialog.getByLabel('Amount (Rs.)').fill('900'); // more than was paid
    await dialog.getByLabel('Reason').fill('Order cancelled');
    await dialog.locator('button[type=submit]').click();
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Amount (Rs.)').fill('500');
    await dialog.locator('button[type=submit]').click();
    await expect(dialog).toHaveCount(0);
    expect((await place.db('Payment').findOne({ order: order._id, status: 'paid' }).lean() || await place.db('Payment').findOne({ order: order._id }).lean()).refundedAmount).toBe(500);
  });

  test('a transfer that was not found tells the customer why', async ({ place }) => {
    const customer = await place.customer();
    const order = await place.buy(customer, { pay: 'EasyPaisa', reference: 'TRX-9999' });
    const cashier = await place.signIn('cashier');
    await cashier.goto('/admin/payments');
    await cashier.getByRole('button', { name: 'Not found' }).click();
    await cashier.getByLabel(/^Reason/).fill('No such transfer');
    await cashier.getByRole('dialog').locator('button[type=submit]').click();
    await expect(cashier.getByRole('dialog')).toHaveCount(0);
    expect((await place.order(order)).isPaid).toBe(false);
    await customer.goto('/orders');
    await customer.getByRole('link', { name: /Fix the payment/ }).click();
    await expect(customer.getByText(/No such transfer/).first()).toBeVisible();
  });
});
