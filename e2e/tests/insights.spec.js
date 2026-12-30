// Insights: from one sentence to the day, the dish and the bill behind it.
const { test, expect } = require('../restaurant');

const PHONE = { viewport: { width: 375, height: 740 } };
const shot = (page, name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }) : null);
// The page scrolls inside #main, so both must fit.
const fits = async (page, name) => expect(await page.evaluate(() => { const main = document.getElementById('main'); return Math.max(document.documentElement.scrollWidth - window.innerWidth, main.scrollWidth - main.clientWidth); }), `${name} fits the screen`).toBeLessThanOrEqual(0);
const DAY = 86400000;

/** Eight weeks of sales. The last four sold less, and the lassi costs more than it brings in. */
const trade = async (place) => {
  const lassi = await place.dish({ name: 'Mango Lassi', price: 200, category: 'Main' });
  await place.db('DishCost').insertMany([{ product: place.karahi._id, cost: 200, from: new Date(Date.now() - 90 * DAY) }, { product: lassi._id, cost: 260, from: new Date(Date.now() - 90 * DAY) }]);
  const today = (await place.api(null, 'GET', '/api/settings')).businessDate;
  let number = 0;
  for (let ago = 1; ago <= 55; ago += 1) {
    if (ago === 28) continue;
    const at = new Date(Date.parse(`${today}T08:00:00Z`) - ago * DAY); // 13:00 in Karachi
    for (let i = 0; i < (ago < 28 ? 1 : 2); i += 1) {
      number += 1;
      const items = [{ name: 'Karahi', qty: 2, price: 500, image: '/k.png', product: place.karahi._id, status: 'served' }, { name: 'Mango Lassi', qty: 1, price: 200, image: '/l.png', product: lassi._id, status: 'served' }];
      const order = await place.db('Order').collection.insertOne({ orderNumber: `T-${number}`, source: 'counter', orderType: 'dine-in', tableLabel: '4', orderItems: items, itemsPrice: 1200, taxPrice: 0, shippingPrice: 0, totalPrice: 1200, refundedAmount: 0, status: 'DELIVERED', isPaid: true, paidAt: at, paidAmount: 1200, paidTax: 0, paymentStatus: 'verified', paymentMethod: 'cash', shippingAddress: {}, statusHistory: [], rounds: [], deliveryFailures: [], createdAt: at, updatedAt: at });
      await place.db('Payment').collection.insertOne({ order: order.insertedId, method: 'cash', amount: 1200, tax: 0, status: 'verified', live: true, part: 1, paidAt: at, refundedAmount: 0, refunds: [], createdAt: at });
    }
  }
};

test('the owner goes from the headline to the dish and to the bill', async ({ place }) => {
  await trade(place);
  const owner = await place.signIn('admin');
  await owner.getByRole('button', { name: 'Business', exact: true }).click();
  await owner.getByRole('link', { name: 'Insights' }).click();
  await expect(owner.getByText(/Sales are 50% lower than on the same weekdays before/)).toBeVisible();
  await shot(owner, 'p7-overview');

  const ticket = owner.getByRole('listitem').filter({ hasText: 'Mango Lassi sells below its cost' });
  await expect(ticket).toContainText('Act now');
  await expect(ticket).toContainText('Raise the price above Rs. 260');
  await ticket.getByRole('link', { name: 'See the dish' }).click();
  await expect(owner.getByRole('dialog', { name: 'Mango Lassi' })).toContainText('What a portion costs: Rs. 260');
  await owner.keyboard.press('Escape');
  await expect(owner.getByRole('dialog')).toHaveCount(0);

  await owner.getByRole('navigation', { name: 'Insights pages' }).getByRole('link', { name: 'Sales' }).click();
  await owner.getByRole('button', { name: 'Show table' }).first().click();
  await owner.getByRole('table', { name: 'Sales over time' }).getByRole('button').first().click();
  await expect(owner).toHaveURL(/period=custom&from=.*&to=/);
  await expect(owner.getByText('1 bill, page 1 of 1')).toBeVisible();
  await owner.getByRole('button', { name: /^T-\d+/ }).click();
  await expect(owner.getByRole('dialog')).toContainText('Karahi');
  await owner.keyboard.press('Escape');
  await owner.getByRole('button', { name: 'Back to the whole period' }).click();
  await expect(owner.getByText('When you are busy')).toBeVisible();

  // The period stays when the page changes.
  await owner.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' }).click();
  await owner.getByRole('navigation', { name: 'Insights pages' }).getByRole('link', { name: 'Costs' }).click();
  await expect(owner).toHaveURL(/insights\/costs\?period=7d/);
  await expect(owner.getByRole('heading', { name: 'Where the money went' })).toBeVisible();
});

test('a manager sees sales but no costs, on a phone', async ({ place }) => {
  await trade(place);
  const manager = await place.signIn('manager', PHONE);
  for (const [path, words] of [['', 'Best sellers'], ['/sales', 'The bills'], ['/menu', 'All dishes'], ['/service', 'Why orders were cancelled'], ['/guests', 'What guests thought']]) {
    await manager.goto(`/admin/insights${path}`);
    await expect(manager.getByRole('heading', { name: words })).toBeVisible();
    await fits(manager, `insights${path}`);
    await expect(manager.getByText(/Left after expenses|Left a portion|Food cost|below its cost/)).toHaveCount(0);
    await shot(manager, `p7-phone${path.replace('/', '-')}`);
  }
  await expect(manager.getByRole('link', { name: 'Costs' })).toHaveCount(0);
  await manager.goto('/admin/insights/costs');
  await expect(manager).toHaveURL(/\/insights$/);
});

test('a new restaurant is told where to begin, and a failure can be tried again', async ({ place }) => {
  const owner = await place.signIn('admin', PHONE);
  await owner.goto('/admin/insights');
  await expect(owner.getByText('No sales in this period yet')).toBeVisible();
  await expect(owner.getByRole('link', { name: 'Open the counter' })).toBeVisible();
  await fits(owner, 'empty insights');

  await owner.route('**/api/analytics/service**', (route) => route.abort());
  await owner.goto('/admin/insights/service');
  await expect(owner.getByRole('alert')).toBeVisible();
  await owner.unroute('**/api/analytics/service**');
  await owner.getByRole('button', { name: 'Try again' }).click();
  await expect(owner.getByText('No orders in this period')).toBeVisible();
});
