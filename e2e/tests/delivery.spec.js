const { test, expect } = require('../restaurant');

test('assign, reassign, fail with a reason, deliver, and hand in the cash', async ({ place }) => {
  await place.hire('rider', 'bilal');
  const order = await place.cooked(await place.customer());
  const manager = await place.signIn('manager');
  const row = () => manager.getByRole('row', { name: new RegExp(order.orderNumber) });
  const give = async (button, name, reason) => {
    await manager.goto('/admin/orders?view=list');
    await row().getByRole('button', { name: button }).click();
    const option = manager.locator('#assign-rider option', { hasText: name });
    await expect(option).toHaveCount(1);
    await manager.locator('#assign-rider').selectOption(await option.getAttribute('value'));
    if (reason) await manager.getByLabel(/^Reason/).fill(reason);
    await manager.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(manager.getByRole('dialog')).toHaveCount(0);
  };
  await give('Choose rider', 'rider');
  const first = await place.signIn('rider');
  await first.goto(`/rider/orders/${order._id}`);
  await expect(first.getByText('House 7, Street 9').first()).toBeVisible();
  await give(/Change/, 'bilal', 'Closer to the guest');

  // The first rider loses the order and the address with it.
  await first.reload();
  await expect(first.getByText('Order not found')).toBeVisible();
  await expect(first.getByText('House 7')).toHaveCount(0);

  const bilal = await place.signIn('bilal');
  await bilal.goto(`/rider/orders/${order._id}`);
  await bilal.getByRole('button', { name: 'Accept assignment' }).click();
  await bilal.getByRole('button', { name: /Picked up/ }).click();
  await bilal.getByRole('button', { name: 'I have arrived' }).click();
  await bilal.getByRole('button', { name: 'Could not deliver' }).click();
  await expect(bilal.getByRole('button', { name: 'Report' })).toBeDisabled();
  await bilal.getByRole('radio').first().check();
  await bilal.getByRole('button', { name: 'Report' }).click();
  await expect.poll(async () => (await place.order(order)).status).toBe('DELIVERY_FAILED');
  expect((await place.order(order)).isPaid).toBe(false);

  await give('Send again', 'bilal');
  await bilal.reload();
  for (const name of ['Accept assignment', /Picked up/, 'I have arrived', /^Collect/, 'Yes, cash collected', 'Mark delivered', 'Yes, delivered']) await bilal.getByRole('button', { name }).click();
  await expect(bilal.getByText('Hidden: this order is finished').first()).toBeVisible();
  await expect(bilal.getByText('House 7')).toHaveCount(0);
  await bilal.goto('/rider/cash');
  await expect(bilal.getByText('Rs. 500').first()).toBeVisible();

  // He hands in too little: someone other than the receiver must approve.
  const cashier = await place.signIn('cashier');
  await cashier.goto('/admin/riders');
  await expect(cashier.getByText(/Open your cash shift before/)).toBeVisible();
  await expect(cashier.getByRole('button', { name: 'Receive cash' })).toBeDisabled();
  await place.api(await place.token('cashier'), 'POST', '/api/shifts', { openingFloat: 0 });
  await cashier.reload();
  await cashier.getByRole('button', { name: 'Receive cash' }).click();
  await cashier.getByLabel(/Cash you counted/).fill('450');
  await cashier.getByLabel('Reason').fill('Lost a note');
  await cashier.getByRole('button', { name: 'Put in my drawer' }).click();
  await expect(cashier.getByText('Waiting for someone else to approve')).toBeVisible();
  await manager.goto('/admin/riders');
  await manager.getByRole('button', { name: 'Approve', exact: true }).click();
  await manager.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await expect.poll(async () => (await place.db('RiderSettlement').findOne().lean()).status).toBe('done');
  await bilal.reload();
  await expect(bilal.getByText('You hold no delivery cash.')).toBeVisible();
});

test('a slow answer cannot bring back an old step on the rider\'s screen', async ({ place }) => {
  const order = await place.cooked(await place.customer());
  const token = await place.token('rider');
  for (const step of ['claim', 'accept']) await place.api(token, 'POST', `/api/rider/${step}/${order._id}`);
  const rider = await place.signIn('rider');
  await rider.goto(`/rider/orders/${order._id}`);
  await expect(rider.getByRole('button', { name: /Picked up/ })).toBeVisible();
  // Hold one answer that was read before the rider presses the button.
  let release;
  let asked;
  const held = new Promise((r) => { release = r; });
  const waiting = new Promise((r) => { asked = r; });
  let first = true;
  await rider.route('**/api/rider/my-orders**', async (route) => {
    if (!first) return route.continue();
    first = false;
    const response = await route.fetch();
    asked();
    await held;
    return route.fulfill({ response });
  });
  await place.db('Order').updateOne({ _id: order._id }, { $set: { priority: 'urgent' } });
  require('../../server/services/socketService').emitEvent('rider', 'orderUpdate', { _id: order._id });
  await waiting;
  await rider.getByRole('button', { name: /Picked up/ }).click();
  await expect.poll(async () => (await place.order(order)).status).toBe('PICKED_UP');
  await rider.waitForTimeout(1500); // the live update comes while that answer is still open
  release();
  await rider.waitForTimeout(1500); // the old answer arrives
  await expect(rider.getByRole('button', { name: 'I have arrived' })).toBeVisible();
});

test('a rider accepts a delivery from the dashboard', async ({ place }) => {
  const rider = await place.signIn('rider');
  const order = await place.cooked(await place.customer());
  await rider.goto('/rider/');
  await rider.getByRole('button', { name: /Accept .*Order/ }).click();
  await expect.poll(async () => String((await place.order(order)).rider)).toBe(place.people.rider.id);
});
