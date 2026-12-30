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
  await bilal.getByRole('button', { name: 'Accept', exact: true }).click();
  await bilal.getByRole('button', { name: /Picked up/ }).click();
  await bilal.getByRole('button', { name: 'I have arrived' }).click();
  await bilal.getByRole('button', { name: 'Could not deliver' }).click();
  await expect(bilal.getByRole('button', { name: 'Report' })).toBeDisabled();
  await bilal.getByText('Customer could not be reached').click();
  await bilal.getByRole('button', { name: 'Report' }).click();
  await expect.poll(async () => (await place.order(order)).status).toBe('DELIVERY_FAILED');
  await expect(bilal.getByRole('link', { name: 'Directions to the restaurant' })).toBeVisible();
  expect((await place.order(order)).isPaid).toBe(false);

  await give('Send again', 'bilal');
  await bilal.reload();
  for (const name of ['Accept', /Picked up/, 'I have arrived', 'I have Rs. 500', 'Yes, delivered']) await bilal.getByRole('button', { name, exact: true }).click();
  await expect(bilal.getByRole('heading', { name: 'Delivered' })).toBeVisible();
  await bilal.reload();
  await expect(bilal.getByText('The address is hidden')).toBeVisible();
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
  await rider.getByRole('button', { name: /^Accept order/ }).click();
  await expect.poll(async () => String((await place.order(order)).rider)).toBe(place.people.rider.id);
});

test('without a connection a step is taken back, and works again afterwards', async ({ place }) => {
  const order = await place.cooked(await place.customer());
  const token = await place.token('rider');
  for (const step of ['claim', 'accept', 'pickup']) await place.api(token, 'POST', `/api/rider/${step}/${order._id}`);
  const rider = await place.signIn('rider');
  await rider.goto(`/rider/orders/${order._id}`);
  const arrived = rider.getByRole('button', { name: 'I have arrived' });
  await expect(arrived).toBeVisible();
  await rider.context().setOffline(true);
  await arrived.click();
  await expect(rider.getByText('No connection', { exact: true })).toBeVisible();
  await expect(rider.getByText('House 7', { exact: false }).first()).toBeVisible(); // the last details stay
  await expect(arrived).toBeVisible(); // not shown as done: the restaurant does not know it
  expect((await place.order(order)).status).toBe('PICKED_UP');
  await rider.context().setOffline(false);
  await expect(rider.getByText('No connection', { exact: true })).toHaveCount(0);
  await arrived.click();
  await expect(rider.getByRole('button', { name: 'I have Rs. 500' })).toBeVisible();
  await expect.poll(async () => (await place.order(order)).status).toBe('ARRIVED');
  place.problems.length = 0; // the browser reported the lost connection
});

test('offline hides the ready orders on this phone, and stays so', async ({ place }) => {
  const order = await place.cooked(await place.customer());
  const rider = await place.signIn('rider', { viewport: { width: 360, height: 740 } });
  await rider.goto('/rider/');
  const accept = rider.getByRole('button', { name: /^Accept order/ });
  await expect(accept).toBeVisible();
  const online = rider.getByRole('switch', { name: 'Online' });
  await online.press('Space');
  await expect(accept).toHaveCount(0);
  await rider.reload();
  await expect(rider.getByText('Ready to ride?')).toBeVisible();
  await rider.locator('label').filter({ has: online }).click(); // the switch a finger sees
  await expect(accept).toBeVisible();
  expect((await place.order(order)).rider).toBeFalsy();
});

test('the rider app reads from the right in Urdu, on the next visit too', async ({ place }) => {
  const order = await place.cooked(await place.customer());
  const rider = await place.signIn('rider', { viewport: { width: 360, height: 740 } });
  await rider.goto('/rider/profile');
  await rider.getByRole('button', { name: 'اردو' }).click();
  await expect(rider.getByRole('heading', { name: 'پروفائل' })).toBeVisible();
  await rider.goto(`/rider/orders/${order._id}`);
  await expect(rider.locator('html')).toHaveAttribute('dir', 'rtl');
  await rider.getByRole('button', { name: 'آرڈر قبول کریں' }).click();
  await rider.getByRole('button', { name: 'قبول کریں', exact: true }).click();
  await expect.poll(async () => (await place.order(order)).status).toBe('ACCEPTED');
});
