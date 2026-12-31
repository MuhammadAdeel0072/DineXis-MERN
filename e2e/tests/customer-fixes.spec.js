// What went wrong for customers in the live test of 2026-12-31, and must not again.
const { test, expect } = require('../restaurant');

const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const PHONE = { width: 375, height: 740 };
const HEART = { off: 'Save Karahi to favourites', on: 'Remove Karahi from favourites' };

test('no address of a staff app is an empty page, with or without its last slash', async ({ place }) => {
  for (const app of ['admin', 'chef', 'rider']) {
    for (const end of ['', '/']) {
      const page = await place.visit();
      await page.goto(`/${app}${end}`);
      await expect(page.getByLabel(/^Password/), `/${app}${end}`).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/${app}/login$`));
    }
  }
});

test('a guest finds the sign-in gate on every private page, and nobody\'s details', async ({ place }) => {
  const guest = await place.visit();
  // What an earlier customer may have left on this device, without a session.
  await guest.addInitScript(() => localStorage.setItem('dinexis_user', JSON.stringify({ firstName: 'Zubaida', email: 'left@example.test', walletBalance: 900 })));
  for (const path of ['/settings', '/profile', '/profile?tab=personal', '/favourites', '/checkout', '/subscriptions', '/reservation']) {
    await guest.goto(path);
    await expect(guest.getByRole('heading', { name: 'Please sign in' }), path).toBeVisible();
    await expect(guest.locator('#main input, #main textarea'), path).toHaveCount(0);
    await expect(guest.getByText(/Zubaida|example\.(com|test)|900/), path).toHaveCount(0);
  }
});

test('a table can be booked while the restaurant has no account for the advance', async ({ place }) => {
  await place.api(await place.token('manager'), 'POST', '/api/tables', { number: '7', seats: 4 });
  const guest = await place.customer('sana', { viewport: PHONE });
  await guest.goto('/reservation');
  await expect(guest.getByText('Advance of Rs. 1,000, paid at the restaurant')).toBeVisible(); // before anything is filled in
  await guest.locator('input[type=date]').fill(inDays(3));
  await guest.getByRole('button', { name: 'Continue' }).click();
  await guest.getByLabel('Phone number').fill('0300 12');
  await guest.getByLabel('Phone number').blur();
  await expect(guest.getByText('Enter a valid mobile number')).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Book the table' })).toBeDisabled();
  await guest.getByLabel('Phone number').fill('+92 300 1234567');
  await guest.getByRole('button', { name: 'Book the table' }).click();
  await expect(guest.getByText('Booking requested')).toBeVisible();
  await expect(guest.getByText('Advance of Rs. 1,000: pay at the restaurant')).toBeVisible();
  const saved = await place.db('Reservation').findOne().lean();
  expect([saved.phone, saved.advanceAmount, saved.paymentMethod, saved.paymentStatus]).toEqual(['03001234567', 1000, 'At restaurant', 'Pending']);

  const cashier = await place.signIn('cashier');
  await cashier.goto('/admin/reservations');
  await expect(cashier.getByText('Rs. 1,000 at restaurant')).toBeVisible();
  await cashier.getByRole('button', { name: /^More about/ }).click();
  await expect(cashier.getByText('Rs. 1,000, to be paid at the restaurant')).toBeVisible();
});

for (const phone of ['+92 300 1112222', '0092-300-1112222', '0300 1112222']) {
  test(`the saved phone ${phone} is good at the checkout without typing it again`, async ({ place }) => {
    const page = await place.customer('sana');
    await place.db('User').updateOne({ email: 'sana@example.test' }, { $set: { phone } });
    await page.goto(`/menu/${place.karahi._id}`);
    await page.getByRole('button', { name: /Add to cart/ }).click();
    await page.goto('/checkout');
    await expect(page.getByLabel('Phone Number')).toHaveValue('03001112222');
    await page.getByLabel('Complete Address').fill('House 7, Street 9');
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await page.getByRole('radio', { name: /^Cash/ }).check();
    await page.getByRole('button', { name: /Review/ }).click();
    await page.getByRole('button', { name: /^Place order/ }).click();
    await expect(page).toHaveURL(/order-success/);
    expect((await place.lastOrder()).shippingAddress.phoneNumber).toBe('03001112222');
  });
}

test('the time on the label is the time of the filter, and without one nothing is made up', async ({ place }) => {
  await place.dish({ name: 'Samosa', price: 80, preparationTime: 15 });
  await place.dish({ name: 'Nihari', price: 600, preparationTime: 20 });
  const page = await place.visit();
  await page.goto('/menu');
  const card = (name) => page.locator('#main li').filter({ hasText: name });
  await expect(card('Samosa')).toContainText('15 min');
  await expect(card('Nihari')).toContainText('20 min');
  await expect(card('Karahi')).not.toContainText(/\bmin\b/);
  await page.getByRole('button', { name: '15 min or less' }).click();
  await expect(page.locator('#main h3')).toHaveText(['Samosa']);
  await page.getByRole('link', { name: 'Samosa' }).click();
  await expect(page.getByText('Ready in 15 min.')).toBeVisible();

  // The owner gives a dish its time, and takes it away again.
  const owner = await place.signIn('admin');
  const set = async (value) => {
    await owner.goto('/admin/menu');
    await owner.getByRole('button', { name: 'Edit Karahi' }).click();
    await owner.getByLabel(/^Ready in, minutes/).fill(value);
    await owner.getByRole('button', { name: 'Save dish' }).click();
    await expect(owner.getByText('Karahi saved')).toBeVisible();
    await page.goto(`/menu/${place.karahi._id}`);
    await expect(page.getByRole('heading', { name: 'Karahi' })).toBeVisible();
  };
  await set('12');
  await expect(page.getByText('Ready in 12 min.')).toBeVisible();
  await set('');
  await expect(page.getByText(/Ready in/)).toHaveCount(0);
});

test('a heart changes at once, everywhere, also while the restaurant answers slowly', async ({ place }) => {
  const page = await place.customer('sana', { viewport: PHONE });
  await page.goto(`/menu/${place.karahi._id}`);
  await page.getByRole('button', { name: HEART.off }).click();
  const kept = async () => (await place.db('User').findOne({ email: 'sana@example.test' }).lean()).favorites.length;
  await expect.poll(kept).toBe(1);

  let release;
  const held = new Promise((r) => { release = r; });
  await page.route('**/api/auth/profile', async (route) => { if (route.request().method() === 'PUT') await held; await route.continue(); });
  await page.goto('/favourites');
  await page.getByRole('button', { name: HEART.on }).click();
  await expect(page.getByText('No favourites yet')).toBeVisible({ timeout: 1500 });
  expect(await kept(), 'the save has not arrived').toBe(1);
  await page.getByRole('link', { name: 'See the menu' }).click();
  await page.getByRole('link', { name: 'Karahi' }).click();
  await expect(page.getByRole('button', { name: HEART.off })).toBeVisible();
  release();
  await expect.poll(kept).toBe(0);
  await expect(page.getByRole('button', { name: HEART.off })).toBeVisible();

  // When it cannot be saved, the heart shows again what is really kept.
  await page.unroute('**/api/auth/profile');
  await page.route('**/api/auth/profile', (route) => (route.request().method() === 'PUT' ? route.abort() : route.continue()));
  await page.getByRole('button', { name: HEART.off }).click();
  await expect(page.getByText(/could not be saved/)).toBeVisible();
  await expect(page.getByRole('button', { name: HEART.off })).toBeVisible();
});

test('the checkout shows no amount before the restaurant has worked it out', async ({ place }) => {
  await place.api(await place.token('admin'), 'PUT', '/api/settings', { taxRatePercent: 10, deliveryFee: 50, freeDeliveryAbove: 0 });
  const page = await place.customer();
  await page.goto(`/menu/${place.karahi._id}`);
  await page.getByRole('button', { name: /Add to cart/ }).click();
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route('**/api/orders/quote', async (route) => { await held; await route.continue(); });
  await page.goto('/checkout');
  const summary = page.getByRole('region', { name: 'Order summary' });
  await expect(summary.locator('dd').filter({ hasText: 'Working it out' })).toHaveCount(3); // tax, delivery, total
  await expect(summary.getByText('…', { exact: true })).toHaveCount(0);
  release();
  await expect(summary.locator('dd').last()).toHaveText('Rs. 600');
  await expect(summary.getByText('Working it out')).toHaveCount(0);
});

test('the wallet is the same on the plans page and in the settings, and survives other changes', async ({ place }) => {
  const page = await place.customer('sana');
  await place.db('User').updateOne({ email: 'sana@example.test' }, { $set: { walletBalance: 1250 } });
  for (const path of ['/subscriptions', '/settings']) {
    await page.goto(path);
    const wallet = page.getByRole('region', { name: 'Wallet' });
    await expect(wallet.getByText('Rs. 1,250')).toBeVisible();
    await expect(wallet.getByRole('button', { name: 'Top up' })).toBeVisible();
  }
  await page.getByText('Email me about my orders').click();
  await expect(page.getByText(/No more emails/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Wallet' }).getByText('Rs. 1,250')).toBeVisible();
  // Nobody can check a top-up payment yet, so it is refused in plain words, on both pages.
  for (const path of ['/subscriptions', '/settings']) {
    await page.goto(path);
    await page.getByRole('button', { name: 'Top up' }).click();
    await page.getByLabel('Amount in rupees').fill('500');
    await page.getByRole('button', { name: 'Top up' }).click();
    await expect(page.getByText(/not available yet/)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Wallet' }).getByText('Rs. 1,250')).toBeVisible();
  }
});
