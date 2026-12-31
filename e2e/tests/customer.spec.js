// What a customer does, on a computer and on a phone.
const { test, expect } = require('../restaurant');

const SIZES = { computer: { width: 1280, height: 800 }, phone: { width: 375, height: 740 } };
const fits = async (page, what) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${what} fits the screen`).toBeLessThanOrEqual(0);
const shot = (page, name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }) : undefined);
const zone = async (place, fields) => {
  const token = await place.token('admin');
  return place.api(token, 'POST', '/api/zones', { name: 'Near', areas: ['Gulberg', 'Model Town'], fee: 120, minOrder: 0, freeAbove: null, days: [], from: '', to: '', ...fields });
};
const inBasket = async (page, place, qty = 1) => {
  await page.goto(`/menu/${place.karahi._id}`);
  for (let i = 1; i < qty; i += 1) await page.getByRole('button', { name: 'Increase quantity' }).click();
  await page.getByRole('button', { name: /Add to cart/ }).click();
};
const toConfirm = async (page) => {
  await page.getByRole('button', { name: 'Continue to Payment' }).click();
  await page.getByRole('radio', { name: /^Cash/ }).check();
  await page.getByRole('button', { name: /Review/ }).click();
};

for (const [size, viewport] of Object.entries(SIZES)) {
  test(`order to a zone, follow it and rate it, on a ${size}`, async ({ place }) => {
    test.setTimeout(150_000);
    await zone(place);
    await zone(place, { name: 'Far', areas: ['Bahria Town'], fee: 300, minOrder: 1500 });
    const page = await place.customer('sana', { viewport });
    await inBasket(page, place);
    await page.goto('/cart');
    await expect(page.getByText('Depends on your area')).toBeVisible();
    await fits(page, 'cart');
    await page.goto('/checkout');
    await page.getByLabel('Phone Number').fill('03001112222');
    await page.getByLabel('Complete Address').fill('House 7, Street 9');

    // Without an area, or below the smallest order, there is no way on.
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await expect(page.getByText('Choose your delivery area.')).toBeVisible();
    await page.getByLabel('Delivery area').selectOption('Bahria Town');
    await expect(page.getByRole('alert').filter({ hasText: '1500' }).first()).toBeVisible();
    await page.getByLabel('Delivery area').selectOption('Gulberg');
    await expect(page.getByText('Rs. 620').filter({ visible: true }).first()).toBeVisible();
    await page.getByLabel('Save this address for next time').check();
    await shot(page, `${size}-checkout`);
    await fits(page, 'checkout');
    await toConfirm(page);
    await page.getByRole('button', { name: /^Place order/ }).click();
    await expect(page).toHaveURL(/order-success/);
    await shot(page, `${size}-confirmation`);
    await fits(page, 'confirmation');

    const order = await place.lastOrder();
    expect([order.totalPrice, order.shippingPrice, order.deliveryZoneName, order.shippingAddress.area]).toEqual([620, 120, 'Near', 'Gulberg']);
    await expect.poll(async () => (await place.db('User').findOne({ email: 'sana@example.test' }).lean()).addresses.length).toBe(1);

    // Nothing below reloads the page: the steps arrive by themselves.
    await page.goto(`/track/${order._id}`);
    await expect(page.getByRole('button', { name: 'Cancel order' })).toBeVisible();
    const chef = await place.token('chef');
    await place.api(chef, 'PUT', `/api/orders/${order._id}/start`);
    await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
    await place.api(chef, 'PUT', `/api/orders/${order._id}/ready`);
    const rider = await place.token('rider');
    for (const step of ['claim', 'accept', 'pickup']) await place.api(rider, 'POST', `/api/rider/${step}/${order._id}`);
    await expect(page.getByRole('link', { name: /Call rider/ })).toBeVisible();
    for (const step of ['arrived', 'collect-cash', 'delivered']) await place.api(rider, 'POST', `/api/rider/${step}/${order._id}`);
    await expect(page.getByRole('link', { name: /Call rider/ })).toHaveCount(0);
    await page.getByText('4 stars', { exact: true }).locator('..').click();
    await page.getByLabel(/Tell the restaurant more/).fill('Hot and quick');
    await page.getByLabel(/Show this to other guests/).check();
    await shot(page, `${size}-tracking`);
    await page.getByRole('button', { name: 'Send feedback' }).click();
    await expect(page.getByRole('heading', { name: 'Your feedback' })).toBeVisible();
    await fits(page, 'tracking');

    const manager = await place.signIn('manager', { viewport });
    await manager.goto('/admin/feedback');
    const row = manager.getByRole('listitem', { name: 'Feedback of' }).filter({ hasText: 'Hot and quick' });
    await row.getByRole('button', { name: 'Show on the website' }).click();
    await expect(row.getByText('On the website')).toBeVisible();
    await row.getByRole('button', { name: /^Answer/ }).click();
    await manager.getByLabel('Your answer').fill('Thank you, come again');
    await manager.getByRole('button', { name: 'Send answer' }).click();
    await expect(row.getByText(/Thank you, come again/)).toBeVisible();
    await shot(manager, `${size}-feedback`);
    await fits(manager, 'feedback');

    await page.goto('/notifications');
    await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
    await page.getByRole('button', { name: 'Mark all as read' }).click();
    await expect(page.getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);
    await shot(page, `${size}-notifications`);
    await fits(page, 'notifications');

    const guest = await place.visit({ viewport });
    await guest.goto('/');
    await expect(guest.getByText('Hot and quick')).toBeVisible();
  });
}

test('a lost reply does not order twice', async ({ place }) => {
  const page = await place.customer();
  await inBasket(page, place);
  await page.goto('/checkout');
  await page.getByLabel('Phone Number').fill('03001112222');
  await page.getByLabel('Complete Address').fill('House 7, Street 9');
  await toConfirm(page);
  // The order reaches the restaurant, but the answer never reaches the customer.
  let lost = 0;
  await page.route(/\/api\/orders$/, async (route) => {
    if (route.request().method() !== 'POST' || lost) return route.fallback();
    lost += 1;
    await route.fetch();
    return route.abort();
  });
  await page.getByRole('button', { name: /^Place order/ }).click();
  await expect.poll(() => place.db('Order').countDocuments()).toBe(1);
  await expect(page.getByRole('button', { name: /^Place order/ })).toBeEnabled();
  const [first] = await place.db('Order').find().lean();
  await page.getByRole('button', { name: /^Place order/ }).click();
  await expect(page).toHaveURL(new RegExp(`order-success\\?id=${first._id}`));
  expect(await place.db('Order').countDocuments()).toBe(1);
  // The same dish again is a new order.
  await place.buy(page);
  expect(await place.db('Order').countDocuments()).toBe(2);
});

test('a price that changed during checkout is shown before anything is ordered', async ({ place }) => {
  const page = await place.customer();
  await inBasket(page, place);
  await page.goto('/checkout');
  await page.getByLabel('Phone Number').fill('03001112222');
  await page.getByLabel('Complete Address').fill('House 7, Street 9');
  await toConfirm(page);
  await place.db('Product').updateOne({ _id: place.karahi._id }, { price: 650 });
  place.clearMenuCache();
  await page.getByRole('button', { name: /^Place order/ }).click();
  await expect(page.getByText(/Prices have changed: your order now comes to Rs. 650/)).toBeVisible();
  expect(await place.db('Order').countDocuments()).toBe(0);
  await expect(page.getByText('Prices have changed since you filled your cart. This is the new total.')).toBeVisible();
  await page.getByRole('button', { name: /^Place order/ }).click();
  await expect(page).toHaveURL(/order-success/);
  expect((await place.lastOrder()).totalPrice).toBe(650);
});

test('addresses are added, changed, made default, used and removed', async ({ place }) => {
  await zone(place);
  const page = await place.customer('sana', { viewport: SIZES.phone });
  await page.goto('/profile?tab=address');
  for (const [label, street, area] of [['Home', 'House 1', 'Gulberg'], ['Work', 'Office 2', 'Model Town']]) {
    await page.getByRole('button', { name: 'Add address' }).click();
    await page.getByLabel('Name of this address').fill(label);
    await page.getByLabel(/House and street/).fill(street);
    await page.getByLabel('Area', { exact: true }).selectOption(area);
    await page.getByRole('button', { name: 'Save address' }).click();
    await expect(page.getByRole('listitem', { name: label })).toBeVisible();
  }
  const work = page.getByRole('listitem', { name: 'Work' });
  await work.getByRole('button', { name: 'Use as default' }).click();
  await expect(work.getByText('Default', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Change Work' }).click();
  await page.getByLabel(/House and street/).fill('Office 22');
  await page.getByRole('button', { name: 'Save address' }).click();
  await expect(work.getByText(/Office 22/)).toBeVisible();
  await shot(page, 'phone-addresses');
  await fits(page, 'addresses');

  await inBasket(page, place);
  await page.goto('/checkout');
  await expect(page.getByRole('radio', { name: /Work/ })).toBeChecked();
  await page.getByLabel('Phone Number').fill('03001112222');
  await toConfirm(page);
  await page.getByRole('button', { name: /^Place order/ }).click();
  await expect(page).toHaveURL(/order-success/);
  const { shippingAddress } = await place.lastOrder();
  expect([shippingAddress.address, shippingAddress.area]).toEqual(['Office 22', 'Model Town']);

  await page.goto('/profile?tab=address');
  await page.getByRole('button', { name: 'Remove Work' }).click();
  await page.getByRole('button', { name: 'Yes, remove' }).click();
  await expect(work).toHaveCount(0);
  await expect(page.getByRole('listitem', { name: 'Home' }).getByText('Default', { exact: true })).toBeVisible();
});

test('a customer cancels, and finds the order in the history', async ({ place }) => {
  const page = await place.customer();
  const order = await place.buy(page);
  await page.goto(`/track/${order._id}`);
  await page.getByRole('button', { name: 'Cancel order' }).click();
  await page.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(page.getByText(/cancelled/i).first()).toBeVisible();
  expect((await place.order(order)).status).toBe('CANCELLED');
  await page.goto('/order-history');
  await expect(page.getByText(/Status: .*cancelled/i)).toBeVisible();
  const other = await place.customer('other');
  await other.goto(`/track/${order._id}`);
  await expect(other.getByText(order.orderNumber)).toHaveCount(0);
});

test('the owner sets up a zone; a manager can only pause it', async ({ place }) => {
  const owner = await place.signIn('admin', { viewport: SIZES.phone });
  await owner.goto('/admin/areas');
  await owner.getByRole('button', { name: 'Add zone' }).click();
  await owner.getByLabel('Name of the zone').fill('Centre');
  await owner.getByLabel('Areas, one on each line').fill('Gulberg\nMozang');
  await owner.getByLabel('Delivery fee (Rs)').fill('90');
  await owner.getByLabel('Smallest order (Rs)').fill('400');
  await fits(owner, 'zone form');
  await owner.getByRole('button', { name: 'Save zone' }).click();
  await expect(owner.getByText('Gulberg, Mozang')).toBeVisible();
  await shot(owner, 'phone-areas');
  const manager = await place.signIn('manager');
  await manager.goto('/admin/areas');
  await expect(manager.getByRole('button', { name: 'Pause Centre' })).toBeVisible();
  await expect(manager.getByRole('button', { name: 'Change Centre' })).toHaveCount(0);
  await manager.getByRole('button', { name: 'Pause Centre' }).click();
  await expect(manager.getByText('Paused', { exact: true }).first()).toBeVisible();
  const page = await place.customer();
  await inBasket(page, place);
  await page.goto('/checkout');
  await page.getByLabel('Phone Number').fill('03001112222');
  await page.getByLabel('Complete Address').fill('House 7');
  await page.getByLabel('Delivery area').selectOption('Mozang');
  await expect(page.getByRole('alert').first()).toBeVisible();
  await page.getByRole('button', { name: 'Continue to Payment' }).click();
  await expect(page.getByRole('button', { name: /^Place order/ })).toHaveCount(0);
});

test('without live updates, tracking and the bell still catch up', async ({ place }) => {
  test.setTimeout(120_000);
  const page = await place.customer('customer', { url: place.stack.polling });
  const order = await place.buy(page);
  await page.goto(`/track/${order._id}`);
  await expect(page.getByRole('button', { name: 'Cancel order' })).toBeVisible();
  await place.api(await place.token('chef'), 'PUT', `/api/orders/${order._id}/start`);
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0, { timeout: 25_000 });
  await expect(page.getByRole('link', { name: /Notifications, 2 new/ })).toBeVisible({ timeout: 40_000 });
});

test('a sign-in code typed quickly keeps every digit', async ({ place }) => {
  const page = await place.visit();
  await page.goto('/signin');
  await page.getByLabel('Email').fill('quick@example.test');
  await page.getByRole('button', { name: 'Send code' }).click();
  const box = (n) => page.getByLabel(`Digit ${n} of 6`);
  await expect(box(1)).toBeFocused();
  // Slowly enough to go past any late jump of the cursor back to the first box.
  for (let n = 1; n <= 5; n += 1) {
    await page.keyboard.type(String(n));
    await expect(box(n + 1)).toBeFocused();
    await page.waitForTimeout(100);
    await expect(box(n + 1)).toBeFocused();
  }
  for (let n = 1; n <= 5; n += 1) await expect(box(n)).toHaveValue(String(n));
});

test('on a slow connection the cart is saved one change at a time, and before the order', async ({ place }) => {
  const page = await place.customer();
  let running = 0; let most = 0; let saves = 0; let duringOrder = 0;
  await page.route('**/api/cart', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    running += 1; saves += 1; most = Math.max(most, running);
    await new Promise((resolve) => { setTimeout(resolve, 2500); });
    const response = await route.fetch();
    running -= 1;
    return route.fulfill({ response });
  });
  await page.route('**/api/orders', (route) => { if (route.request().method() === 'POST') duringOrder = running; return route.continue(); });
  await inBasket(page, place);
  await page.goto('/cart');
  await expect.poll(() => saves).toBe(1);
  await page.getByRole('button', { name: 'Increase quantity' }).click();
  await expect.poll(() => saves, { timeout: 15000 }).toBe(2);
  await expect.poll(() => running, { timeout: 15000 }).toBe(0);
  expect(most, 'saves at the same moment').toBe(1);
  const order = await place.buy(page);
  expect(order.orderItems).toHaveLength(1);
  expect(duringOrder, 'saves still running when the order was sent').toBe(0);
  await expect.poll(() => running, { timeout: 15000 }).toBe(0);
  expect(most, 'saves at the same moment').toBe(1);
});

for (const [name, viewport] of Object.entries(SIZES)) {
  test(`the menu is chosen from labelled lists, and a dish fits the first screen, on a ${name}`, async ({ place }) => {
    await place.dish({ name: 'Gulab jamun', category: 'sweets', price: 200, isVegetarian: true, preparationTime: 5 });
    await place.dish({ name: 'Kheer', category: 'sweets', price: 300, preparationTime: 30 });
    const token = await place.token('admin');
    await place.api(token, 'POST', '/api/categories', { name: 'Nothing in it' });
    const page = await place.visit({ viewport });
    await page.goto('/menu');
    await expect(page.getByRole('status').filter({ hasText: '3 dishes' })).toBeVisible();
    const category = page.getByRole('combobox', { name: /^Category/ });
    await category.click();
    await expect(page.getByRole('option')).toHaveText(['All dishes3', 'Main1', 'Sweets2']); // none without a dish
    await fits(page, 'the open list');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('option')).toHaveCount(0);
    await category.press('Enter');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(category).toContainText('Sweets');
    await page.getByRole('combobox', { name: /^Sort by/ }).click();
    await page.getByRole('option', { name: 'Price: high to low' }).click();
    await expect(page.locator('#main h3')).toHaveText(['Kheer', 'Gulab jamun']);

    await page.getByRole('link', { name: 'Kheer' }).click();
    for (const seen of [page.getByRole('heading', { name: 'Kheer' }), page.getByRole('button', { name: /^Add/ })]) await expect(seen).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.locator('#main h3')).toHaveText(['Kheer', 'Gulab jamun']); // still what was chosen
    await page.getByRole('button', { name: 'Vegetarian' }).click();
    await expect(page.locator('#main h3')).toHaveText(['Gulab jamun']);
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(page.locator('#main h3')).toHaveCount(3);
  });
}
