// Outside services and loyalty, on the real screens. The services themselves are
// played by a stand-in on this computer (server/tests/helpers/outside.js).
const { test, expect } = require('../restaurant');

const SIZES = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 740 } };
const shot = (page, name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }) : null);
// Admin pages scroll inside #main, so both must fit.
const fits = async (page, name) => expect(await page.evaluate(() => { const main = document.getElementById('main'); return Math.max(document.documentElement.scrollWidth - window.innerWidth, main ? main.scrollWidth - main.clientWidth : 0); }), `${name} fits the screen`).toBeLessThanOrEqual(0);

let outside;
test.beforeEach(async ({ place }) => {
  outside = require('../../server/tests/helpers/outside');
  await outside.connect(); outside.reset();
  process.env.PUBLIC_URL = place.stack.live;
  process.env.ADMIN_URL = `${place.stack.live}/admin`;
});
test.afterEach(() => outside?.disconnect());
const work = () => require('../../server/services/integrations/worker').tick('separate', Date.now() + 15000);

const card = (page, name) => page.getByRole('region', { name, exact: true });
const setUp = async (page, name, fields) => {
  await card(page, name).getByRole('button', { name: `Set up ${name}` }).click();
  const dialog = page.getByRole('dialog', { name: `Set up ${name}` });
  for (const [label, value] of Object.entries(fields)) {
    const field = dialog.getByLabel(label);
    if (value === true) await field.check(); else await field.fill(value);
  }
  return dialog;
};
const switchOn = async (page, item) => {
  await item.getByRole('button', { name: 'Switch on' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Switch on' }).click();
  await expect(item.getByText('On', { exact: true })).toBeVisible();
};
const SAFEPAY = () => ({ 'Public API key': outside.KEYS.safepay.publicKey, 'Secret key': outside.KEYS.safepay.secretKey, 'Webhook shared secret': outside.KEYS.safepay.webhookSecret });

for (const [size, viewport] of Object.entries(SIZES)) {
  test(`online payments from setting up to the kitchen, on a ${size}`, async ({ place }) => {
    const owner = await place.signIn('admin', { viewport });
    await owner.goto('/admin/integrations');
    await expect(card(owner, 'Safepay')).toBeVisible();
    await shot(owner, `p8-${size}-integrations-empty`);
    await fits(owner, 'integrations');

    // The sandbox first: only a test payment.
    outside.environment = 'sandbox';
    let dialog = await setUp(owner, 'Safepay', SAFEPAY());
    await shot(owner, `p8-${size}-safepay-setup`);
    await dialog.getByRole('button', { name: 'Save' }).click();
    const sandbox = card(owner, 'Safepay').getByRole('listitem', { name: 'Safepay sandbox' });
    await sandbox.getByRole('button', { name: 'Test', exact: true }).click();
    await sandbox.getByRole('button', { name: 'Make a test payment' }).click();
    await owner.getByRole('button', { name: 'Pay', exact: true }).click();
    await expect(owner.getByText('The test payment arrived')).toBeVisible();
    await expect(card(owner, 'Online payments').getByText(/test payment/)).toBeVisible();

    // Customers cannot pay online until the live account is on.
    const customer = await place.customer('sana', { viewport });
    outside.environment = 'production';
    await owner.getByRole('button', { name: 'Connections' }).click();
    await card(owner, 'Safepay').getByRole('button', { name: 'Set up Safepay' }).click();
    dialog = owner.getByRole('dialog', { name: 'Set up Safepay' });
    await dialog.getByRole('radio', { name: /Live/ }).check();
    for (const [label, value] of Object.entries(SAFEPAY())) await dialog.getByLabel(label).fill(value);
    await dialog.getByRole('button', { name: 'Save' }).click();
    const live = card(owner, 'Safepay').getByRole('listitem', { name: 'Safepay live' });
    await live.getByRole('button', { name: 'Test', exact: true }).click();
    await expect(live.getByText(/Safepay accepted/)).toBeVisible();
    await switchOn(owner, live);
    expect(await owner.content()).not.toContain(outside.KEYS.safepay.secretKey);
    await shot(owner, `p8-${size}-integrations`);
    await fits(owner, 'integrations');

    await customer.goto(`/menu/${place.karahi._id}`);
    await customer.getByRole('button', { name: /Add to cart/ }).click();
    await customer.goto('/checkout');
    await customer.getByLabel('Phone Number').fill('03001112222');
    await customer.getByLabel('Complete Address').fill('House 7, Street 9');
    await customer.getByRole('button', { name: 'Continue to Payment' }).click();
    await customer.getByRole('radio', { name: /^Card or bank app/ }).check();
    await shot(customer, `p8-${size}-checkout-online`);
    await fits(customer, 'checkout');
    await customer.getByRole('button', { name: /Review/ }).click();
    await customer.getByRole('button', { name: 'Confirm and pay' }).click();

    // They leave the payment page, and come back to it.
    await customer.getByRole('link', { name: 'Cancel' }).click();
    await expect(customer.getByRole('heading', { name: 'Your order is not paid yet' })).toBeVisible();
    await shot(customer, `p8-${size}-not-paid`);
    await fits(customer, 'not paid');
    const chef = await place.token('chef');
    expect(JSON.stringify(await place.api(chef, 'GET', '/api/chef/orders'))).not.toContain((await place.lastOrder()).orderNumber);
    await customer.getByRole('button', { name: 'Pay now' }).click();
    await customer.getByRole('button', { name: 'Pay', exact: true }).click();
    await expect(customer.getByRole('heading', { name: 'The kitchen has your order' })).toBeVisible();
    const order = await place.lastOrder();
    expect([order.isPaid, order.paymentMethod, await place.db('Payment').countDocuments({ order: order._id })]).toEqual([true, 'Online', 1]);
    expect(JSON.stringify(await place.api(chef, 'GET', '/api/chef/orders'))).toContain(order.orderNumber);

    // The message that arrives afterwards changes nothing, and is listed.
    const sent = outside.message([...outside.trackers.keys()].at(-1));
    expect((await fetch(`${place.stack.live}/api/webhooks/safepay`, { method: 'POST', ...sent })).status).toBe(200);
    await work();
    expect(await place.db('Payment').countDocuments({ order: order._id })).toBe(1);
    await owner.getByRole('button', { name: 'Messages', exact: true }).click();
    await expect(card(owner, 'Messages').getByText('payment.succeeded')).toBeVisible();
    await owner.getByRole('button', { name: /^Online payments/ }).click();
    await expect(card(owner, 'Online payments').getByText(new RegExp(order.orderNumber))).toBeVisible();
    await shot(owner, `p8-${size}-payments`);
    await fits(owner, 'online payments');
  });

  test(`the tax office and the books, on a ${size}`, async ({ place }) => {
    const owner = await place.signIn('admin', { viewport });
    await owner.goto('/admin/integrations');
    const dialog = await setUp(owner, 'PRA e-IMS (Punjab)', { 'Access token': outside.KEYS.pra.token, 'POS ID': '900001', 'PCT code for your dishes': '98010000' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    const pra = card(owner, 'PRA e-IMS (Punjab)').getByRole('listitem').first();
    await switchOn(owner, pra);

    // One bill arrives, the next gets no answer: a person decides, nothing is sent twice.
    const customer = await place.customer();
    const admin = await place.token('admin');
    const sell = async () => place.api(admin, 'PUT', `/api/orders/${(await place.buy(customer))._id}/pay`, {});
    await sell();
    await work();
    expect(outside.bills).toHaveLength(1);
    outside.trouble.push(({ who }) => (who === 'pra' ? 'hang' : undefined));
    await sell();
    await work();
    outside.trouble.length = 0;
    await work();
    expect(outside.bills).toHaveLength(1);
    await owner.reload();
    await owner.getByRole('button', { name: /^Tax office/ }).click();
    const bills = card(owner, 'Bills for the tax office');
    await expect(bills.getByText(/PRA number 5/)).toBeVisible();
    await shot(owner, `p8-${size}-tax-office`);
    await fits(owner, 'tax office');
    await bills.getByRole('button', { name: /Say what happened/ }).click();
    await owner.getByRole('dialog').getByRole('button', { name: 'No, it is not there' }).click();
    await expect(owner.getByRole('dialog')).toHaveCount(0);
    await work();
    expect(outside.bills).toHaveLength(2);

    // Xero: sign in on its page, choose accounts, switch on.
    await owner.getByRole('button', { name: 'Connections' }).click();
    const books = await setUp(owner, 'Xero', { 'Client ID': outside.KEYS.xero.clientId, 'Client secret': outside.KEYS.xero.clientSecret, 'First day to send': '2026-01-01' });
    await books.getByRole('button', { name: 'Save' }).click();
    const xero = card(owner, 'Xero').getByRole('listitem').first();
    await xero.getByRole('button', { name: 'Sign in to Xero' }).click();
    await owner.getByRole('link', { name: 'Allow' }).click();
    await expect(owner.getByText('Signed in', { exact: true })).toBeVisible();
    await xero.getByRole('button', { name: 'Choose accounts' }).click();
    const accounts = owner.getByRole('dialog', { name: 'Accounts in Xero' });
    await expect(accounts.getByRole('button', { name: 'Save accounts' })).toBeVisible();
    for (const select of await accounts.getByRole('combobox').all()) await select.selectOption({ index: 1 });
    await shot(owner, `p8-${size}-accounts`);
    await accounts.getByRole('button', { name: 'Save accounts' }).click();
    await xero.getByRole('button', { name: 'Test', exact: true }).click();
    await expect(xero.getByText(/Xero answered/)).toBeVisible();
    await switchOn(owner, xero);
    await owner.getByRole('button', { name: 'Accounting' }).click();
    await expect(owner.getByText('No day was sent yet. Days are sent when you close them.')).toBeVisible();
    await owner.getByRole('button', { name: 'Sent and waiting' }).click();
    await expect(card(owner, 'What was sent').getByRole('listitem').first()).toBeVisible();
    await shot(owner, `p8-${size}-work`);
    await fits(owner, 'sent and waiting');
  });

  test(`points from the program to a reward, on a ${size}`, async ({ place }) => {
    const owner = await place.signIn('admin', { viewport });
    await owner.goto('/admin/loyalty');
    await owner.getByRole('button', { name: 'Add a reward' }).click();
    const reward = owner.getByRole('region', { name: 'Rewards' });
    await reward.getByLabel('Name').fill('Rs. 200 off');
    await reward.getByLabel('Costs (points)').fill('60');
    await reward.getByLabel('Rupees off').fill('200');
    const invite = owner.getByRole('region', { name: 'Inviting friends' });
    await invite.getByLabel('Customers can invite friends').check();
    await invite.getByLabel('Points for the friend').fill('20');
    await invite.getByLabel('Points for who invited').fill('50');
    await owner.getByRole('button', { name: 'Save program' }).click();
    await expect(owner.getByText('Loyalty program saved')).toBeVisible();
    await shot(owner, `p8-${size}-loyalty`);
    await fits(owner, 'loyalty');

    const customer = await place.customer('sana', { viewport });
    // The owner gives points, with a reason that the customer sees.
    await owner.goto('/admin/users');
    await owner.getByRole('button', { name: /^Points of .*sana@/ }).click();
    const points = owner.getByRole('dialog', { name: /^Points of/ });
    await points.getByLabel('Add or take points').fill('100');
    await points.getByLabel(/^Reason/).fill('Sorry for the wait');
    await points.getByRole('button', { name: 'Change points' }).click();
    await expect(points.getByText('Sorry for the wait')).toBeVisible();
    await shot(owner, `p8-${size}-points-dialog`);

    await customer.goto('/profile?tab=points');
    await expect(customer.getByText('Sorry for the wait')).toBeVisible();
    await expect(customer.getByText('You have enough points')).toBeVisible();
    await expect(customer.getByRole('heading', { name: 'Invite a friend' })).toBeVisible();
    await shot(customer, `p8-${size}-my-points`);
    await fits(customer, 'my points');

    await customer.goto(`/menu/${place.karahi._id}`);
    await customer.getByRole('button', { name: /Add to cart/ }).click();
    await customer.goto('/checkout');
    await customer.getByLabel('Phone Number').fill('03001112222');
    await customer.getByLabel('Complete Address').fill('House 7, Street 9');
    await customer.getByRole('button', { name: 'Continue to Payment' }).click();
    await customer.getByRole('radio', { name: /Rs. 200 off/ }).check();
    await expect(customer.getByText('−Rs. 200').filter({ visible: true }).first()).toBeVisible();
    await shot(customer, `p8-${size}-reward`);
    await fits(customer, 'reward');
    await customer.getByRole('button', { name: /Review/ }).click();
    await customer.getByRole('button', { name: /^Place order/ }).click();
    await expect(customer.getByRole('heading', { name: 'The kitchen has your order' })).toBeVisible();
    const order = await place.lastOrder();
    expect([order.discount, order.itemsPrice]).toEqual([200, 500]);
    await customer.goto('/profile?tab=points');
    await expect(customer.getByRole('region', { name: 'Your points' })).toContainText('40');
    await customer.goto(`/track/${order._id}`);
    await expect(customer.getByText('Rs. 200 off')).toBeVisible();
    // The order is cancelled: the points come back.
    await customer.getByRole('button', { name: 'Cancel order' }).click();
    await customer.getByRole('button', { name: 'Yes, cancel' }).click();
    await expect.poll(async () => (await place.db('User').findOne({ email: 'sana@example.test' }).lean()).loyaltyPoints).toBe(100);
  });
}

test('the assistant explains, and only with permission to see', async ({ place }) => {
  const owner = await place.signIn('admin');
  await owner.goto('/admin/integrations');
  const dialog = await setUp(owner, 'Claude', { 'API key': outside.KEYS.claude.apiKey, 'I agree that sales, stock and service totals are sent to Anthropic': true });
  await dialog.getByRole('button', { name: 'Save' }).click();
  const claude = card(owner, 'Claude').getByRole('listitem').first();
  await claude.getByRole('button', { name: 'Test', exact: true }).click();
  await switchOn(owner, claude);
  await owner.goto('/admin/insights');
  await owner.getByRole('button', { name: 'Explain', exact: true }).click();
  const panel = card(owner, 'Assistant');
  await expect(panel.getByText('Sales went up.')).toBeVisible();
  await shot(owner, 'p8-assistant');
  await panel.getByRole('button', { name: 'Keep: Look at the menu' }).click();
  await expect(panel.getByText('You kept this')).toBeVisible();

  // A manager may look at the connections only when the owner allowed it, and never change them.
  const manager = await place.signIn('manager');
  const business = manager.getByRole('button', { name: 'Business', exact: true });
  await business.click();
  await expect(manager.getByRole('link', { name: 'Reports' })).toBeVisible();
  await expect(manager.getByRole('link', { name: 'Integrations' })).toHaveCount(0);
  await expect(manager.getByRole('link', { name: 'Loyalty' })).toHaveCount(0);
  await place.db('User').updateOne({ _id: place.people.manager.id }, { $set: { 'permissionChanges.added': ['integrations.view'] } });
  await manager.reload();
  await business.click();
  await manager.getByRole('link', { name: 'Integrations' }).click();
  await expect(card(manager, 'Claude').getByText('On', { exact: true })).toBeVisible();
  await expect(manager.getByRole('button', { name: /Switch off|Set up|Change|Test/ })).toHaveCount(0);
  await expect(manager.getByRole('button', { name: 'Messages' })).toHaveCount(0);
});
