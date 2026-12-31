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
  await admin.getByRole('button', { name: /^More about/ }).click();
  await expect(admin.getByText('Window table')).toBeVisible();
  await expect(admin.getByText(/ADV-77/)).toBeVisible();
  // Only the filter names the states: nothing here changes a booking.
  await expect(admin.getByRole('dialog').getByRole('button', { name: /confirm|cancel|table|finish|received/i })).toHaveCount(0);
  await admin.keyboard.press('Escape');
  await expect(admin.getByRole('listitem').getByRole('button', { name: /confirm|cancel|finish/i })).toHaveCount(0);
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

const PAGES = {
  admin: ['', 'menu', 'deals', 'orders', 'schedule', 'reservations', 'payments', 'staff', 'users', 'reports', 'stock', 'stock?tab=recipes', 'stock?tab=buying', 'stock?tab=suppliers', 'stock?tab=waste', 'stock?tab=dishes', 'counter', 'tables', 'takeaway', 'shifts', 'riders', 'activity', 'settings', 'subscriptions', 'areas', 'feedback', 'roster', 'hours', 'clock', 'pay', 'checklists', 'branches', 'my-work'],
  chef: ['', 'orders', 'ready', 'availability', 'stock', 'my-work', 'alerts', 'settings'],
  rider: ['', 'orders', 'cash', 'my-work', 'profile'],
};
for (const [role, paths] of Object.entries(PAGES)) {
  test(`every ${role} page opens`, async ({ place }) => {
    await place.buy(await place.customer());
    const page = await place.signIn(role);
    for (const path of paths) {
      await page.goto(`/${role}/${path}`);
      await expect(page.getByRole('heading').first(), path).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expect(page.locator('.dx-alert-error, [data-kind=error]'), path).toHaveCount(0);
      await expect(page.locator('.dx-skeleton'), path).toHaveCount(0);
    }
  });
}
// The pages clip what is too wide, so the page's own width says nothing: look for
// parts beyond the edge, except inside something that scrolls sideways.
const beyondTheEdge = () => [...document.querySelectorAll('body *')].filter((element) => {
  const box = element.getBoundingClientRect();
  if (!box.width || !element.checkVisibility() || element.closest('.sr-only, .leaflet-container, svg') || (box.right <= innerWidth + 1 && box.left >= -1)) return false;
  for (let around = element.parentElement; around !== document.body; around = around.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(around).overflowX)) return false;
  return true;
}).map((element) => element.textContent.trim().slice(0, 40));
test('the sun and moon button changes the theme before and after signing in, and it stays', async ({ place, browser }) => {
  const theme = (page) => page.evaluate(() => document.documentElement.dataset.theme);
  const visitor = await (await browser.newContext({ viewport: { width: 340, height: 700 } })).newPage();
  for (const path of ['', 'signin', 'admin/login', 'chef/login', 'rider/login']) {
    await visitor.goto(`${place.stack.live}/${path}`);
    await visitor.evaluate(() => localStorage.removeItem('dinexis-theme'));
    await visitor.reload();
    await visitor.getByRole('button', { name: 'Dark theme' }).click();
    expect(await theme(visitor), path).toBe('dark');
    await visitor.reload();
    await expect(visitor.getByRole('button', { name: 'Light theme' }), path).toBeVisible();
    expect(await theme(visitor), `${path} after a reload`).toBe('dark');
    expect(await visitor.evaluate(beyondTheEdge), `${path} fits`).toEqual([]);
  }
  await visitor.context().close();
  for (const role of ['admin', 'chef', 'rider']) {
    const page = await place.signIn(role, { viewport: { width: 340, height: 700 } });
    await page.goto(`/${role}/`);
    await page.getByRole('button', { name: 'Dark theme' }).click();
    await expect(page.getByRole('button', { name: 'Light theme' })).toBeVisible();
    expect(await theme(page), role).toBe('dark');
    expect(await page.evaluate(beyondTheEdge), `${role} home fits`).toEqual([]);
  }
});

test('the top of the kitchen screen fits every phone, also with wide letters', async ({ place }) => {
  // Letters are wider on some phones, and until the restaurant's own have loaded.
  const page = await place.signIn('chef', { viewport: { width: 360, height: 740 } });
  for (const path of ['', 'availability', 'my-work', 'settings']) {
    await page.goto(`/chef/${path}`);
    await expect(page.getByRole('button', { name: 'Dark theme' })).toBeVisible();
    await page.addStyleTag({ content: 'header, header * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    for (const width of [320, 340, 360, 379, 380, 412]) {
      await page.setViewportSize({ width, height: 740 });
      expect(await page.evaluate(() => { const row = document.querySelector('header.lg\\:hidden'); return row.scrollWidth - row.clientWidth; }), `${path} fits ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test('every kitchen page fits a small phone and a wall screen', async ({ place }) => {
  await place.buy(await place.customer());
  const page = await place.signIn('chef', { viewport: { width: 360, height: 740 } });
  for (const [width, height] of [[360, 740], [1024, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    for (const path of [...PAGES.chef, 'orders?view=wall']) {
      await page.goto(`/chef/${path}`);
      await expect(page.getByRole('heading').first(), path).toBeVisible();
      expect(await page.evaluate(beyondTheEdge), `${path} fits ${width}`).toEqual([]);
    }
  }
});
test('every rider page fits a small phone, in English and in Urdu', async ({ place }) => {
  const order = await place.cooked(await place.customer());
  const token = await place.token('rider');
  for (const step of ['claim', 'accept', 'pickup']) await place.api(token, 'POST', `/api/rider/${step}/${order._id}`);
  const page = await place.signIn('rider', { viewport: { width: 340, height: 700 } });
  for (const language of ['en', 'ur']) {
    await page.evaluate((chosen) => localStorage.setItem('i18nextLng', chosen), language);
    for (const path of [...PAGES.rider, 'orders?tab=active', 'route', `orders/${order._id}`]) {
      await page.goto(`/rider/${path}`);
      await expect(page.getByRole('heading').first(), path).toBeVisible();
      await expect(page.locator('.dx-skeleton'), path).toHaveCount(0);
      expect(await page.evaluate(beyondTheEdge), `${path} fits in ${language}`).toEqual([]);
    }
  }
});
test('every customer page opens, also on a phone', async ({ place }) => {
  const page = await place.customer('customer', { viewport: { width: 375, height: 740 } });
  for (const path of ['', 'menu', `menu/${place.karahi._id}`, 'cart', 'orders', 'order-history', 'help', 'reservation', 'profile', 'plans', 'plans/new', 'subscriptions', 'settings', 'notifications', 'profile?tab=address', 'profile?tab=notifications']) {
    await page.goto(`/${path}`);
    await expect(page.getByRole('heading').first(), path).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.dx-alert-error, [data-kind=error]'), path).toHaveCount(0);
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
    await expect(chef.getByText('All caught up')).toBeVisible();
    await chef.context().setOffline(true);
    const order = await place.buy(await place.customer());
    await expect(chef.getByText(/No connection since/)).toBeVisible({ timeout: 25_000 });
    await chef.context().setOffline(false);
    await expect(chef.getByRole('heading', { name: order.orderNumber })).toBeVisible({ timeout: 25_000 });
    await expect(chef.getByText(/No connection since/)).toHaveCount(0);
  });
});

test('the admin app starts small, and a page not opened before still opens without internet', async ({ place }) => {
  const admin = await place.visit();
  const scripts = new Map();
  admin.on('response', async (res) => { if (/\/admin\/assets\/.*\.js$/.test(res.url())) scripts.set(res.url(), Number((await res.body().catch(() => '')).length)); });
  await admin.goto('/admin/login');
  await admin.waitForLoadState('networkidle');
  const first = [...scripts.values()].reduce((sum, size) => sum + size, 0);
  expect(first, `${Math.round(first / 1024)} KB of scripts for the first screen`).toBeLessThan(700 * 1024);

  const cashier = await place.signIn('cashier');
  await cashier.goto('/admin/counter');
  await expect(cashier.getByRole('heading').first()).toBeVisible();
  // The other pages come by themselves, a moment after the first one.
  await expect.poll(() => cashier.evaluate(() => performance.getEntriesByType('resource').filter((r) => /\/assets\/(Tables|Takeaway|CashShifts|Insights)-.*\.js$/.test(r.name)).length)).toBe(4);
  await cashier.context().setOffline(true);
  await cashier.getByRole('link', { name: 'Takeaway' }).click();
  await expect(cashier.getByRole('heading', { name: /Takeaway/ }).first()).toBeVisible();
  await expect(cashier.getByText('Something went wrong')).toHaveCount(0);
});
