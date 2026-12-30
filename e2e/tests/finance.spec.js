const { test, expect } = require('../restaurant');

// Pictures of the finance pages, when a folder is given.
const picture = async (page, name) => { if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/${name}.png`, fullPage: true }); };
const sell = async (place, token, payment) => (await place.api(token, 'POST', '/api/pos/orders', {
  orderItems: [{ product: String(place.karahi._id), qty: 2 }], orderType: 'pickup', payment,
})).order;

test.describe('Finance', () => {
  test.beforeEach(({ place }) => place.db('PaymentConfig').create({ easypaisaNumber: '03451234567' }));

  test('a whole night: expense, forgotten drawer, statement, and a locked day', async ({ place }) => {
    const till = await place.token('cashier');
    await place.api(till, 'POST', '/api/shifts', { openingFloat: 1000 });
    await sell(place, till, { method: 'cash', tendered: 1000 });
    await sell(place, till, { method: 'EasyPaisa', reference: 'TRX-1', received: true });

    // The cashier buys milk with money from the drawer.
    const cashier = await place.signIn('cashier');
    await cashier.goto('/admin/expenses');
    await cashier.getByRole('button', { name: 'Record an expense' }).click();
    await expect(cashier.getByLabel('Paid from')).toHaveCount(0); // only their own drawer
    await cashier.getByLabel('What was it for?').fill('Milk');
    await cashier.getByLabel('Amount (Rs.)').fill('200');
    await cashier.getByLabel('Type of expense').selectOption('Ingredients');
    await cashier.getByRole('button', { name: 'Save expense' }).click();
    await expect(cashier.getByRole('listitem').filter({ hasText: 'Milk' })).toContainText('Rs. 200');

    // The day cannot close over an open drawer.
    const manager = await place.signIn('manager');
    await manager.goto('/admin/closing');
    await expect(manager.getByText('Cash shifts still open (1)')).toBeVisible();
    await expect(manager.getByRole('button', { name: 'Close the day' })).toBeDisabled();
    await picture(manager, 'closing-open');

    // The cashier went home, so the manager counts: Rs 10 is missing.
    await manager.goto('/admin/shifts');
    await manager.getByRole('button', { name: 'Count and close' }).click();
    await manager.getByLabel('Cash you counted (Rs.)').fill('1790');
    await manager.getByLabel('Why are you counting it?').fill('Left without closing');
    await manager.getByRole('button', { name: 'Close this shift' }).click();
    await expect(manager.getByRole('dialog')).toHaveCount(0);
    await expect(manager.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0); // they counted it
    const owner = await place.signIn('admin');
    await owner.goto('/admin/shifts');
    await owner.getByRole('button', { name: 'Approve', exact: true }).click();
    await owner.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(owner.getByRole('dialog')).toHaveCount(0);

    // The wallet is compared with its statement.
    await manager.goto('/admin/closing');
    await manager.getByRole('button', { name: 'Compare', exact: true }).click();
    await manager.getByLabel('Money received (Rs.)').fill('900');
    await manager.getByLabel('Money sent (Rs.)').fill('0');
    await expect(manager.getByText(/Someone else must approve/)).toBeVisible();
    await manager.getByLabel('Money received (Rs.)').fill('1000');
    await manager.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(manager.getByText('Compared', { exact: true })).toBeVisible();

    // What is left open needs a reason.
    await expect(manager.getByRole('button', { name: 'Close the day' })).toBeDisabled();
    await manager.getByLabel(/To leave it open/).fill('Guests are still eating');
    await manager.getByRole('button', { name: 'Close the day' }).click();
    await manager.getByRole('button', { name: 'Close and lock the day' }).click();
    await expect(manager.getByRole('heading', { name: /is closed/ })).toBeVisible();
    await expect(manager.getByText('Guests are still eating')).toBeVisible();
    await expect(manager.getByRole('alert')).toHaveCount(0);
    expect(place.stack.outbox.filter((m) => m.to === place.people.admin.email)).toHaveLength(1);
    for (const [button, file] of [['Download PDF', /^closing-.*\.pdf$/], ['Download Excel', /^closing-.*\.xlsx$/]]) {
      const [download] = await Promise.all([manager.waitForEvent('download'), manager.getByRole('button', { name: button }).click()]);
      expect(download.suggestedFilename()).toMatch(file);
    }
    await picture(manager, 'closing-closed');

    const [closing] = await place.db('DayClose').find().lean();
    expect([closing.figures.sales.net, closing.figures.expenses.total, closing.figures.cash.difference]).toEqual([2000, 200, -10]);
    // The next sale belongs to the next day.
    await place.api(till, 'POST', '/api/shifts', { openingFloat: 0 });
    await sell(place, till, { method: 'cash', tendered: 1000 });
    await manager.reload();
    await expect(manager.getByRole('region', { name: 'Sales' })).toContainText('Rs. 2,000');
  });

  test('a part of a cash payment is sent back from a chosen account', async ({ place }) => {
    const till = await place.token('cashier');
    await place.api(till, 'POST', '/api/shifts', { openingFloat: 0 });
    const order = await sell(place, till, { method: 'cash', tendered: 1000 });
    const manager = await place.signIn('manager');
    await manager.goto('/admin/payments');
    await manager.getByRole('group', { name: 'Show' }).getByRole('button', { name: /all/i }).last().click();
    await manager.getByRole('button', { name: 'Refund', exact: true }).first().click();
    const dialog = manager.getByRole('dialog');
    await dialog.getByRole('button', { name: 'A part' }).click();
    await dialog.getByLabel('Amount (Rs.)').fill('250.50');
    await dialog.locator('select').first().selectOption('transfer');
    await dialog.getByLabel('Sent from').selectOption('JazzCash');
    await dialog.getByLabel('Reason').fill('One dish was cold');
    await picture(manager, 'refund');
    await dialog.locator('button[type=submit]').click();
    await expect(dialog).toHaveCount(0);
    const payment = await place.db('Payment').findOne({ order: order._id }).lean();
    expect([payment.refundedAmount, payment.refunds[0].account]).toEqual([250.5, 'JazzCash']);
    await manager.goto('/admin/finance');
    await expect(manager.getByRole('region', { name: 'Sales', exact: true })).toContainText('Rs. 749.50');
    await expect(manager.getByRole('row', { name: /JazzCash/ })).toContainText('250.50');
  });

  test('the owner sees profit from entered costs only; a manager cannot open it', async ({ place }) => {
    const owner = await place.signIn('admin');
    await owner.goto('/admin/profit');
    await owner.getByRole('button', { name: 'Set the cost of Karahi' }).click();
    await owner.getByLabel('Cost of one portion (Rs.)').fill('300');
    await owner.getByRole('button', { name: 'Save cost' }).click();
    await expect(owner.getByRole('dialog')).toHaveCount(0);
    const till = await place.token('cashier');
    await place.api(till, 'POST', '/api/shifts', { openingFloat: 0 });
    await sell(place, till, { method: 'cash', tendered: 1000 });
    await owner.goto('/admin/expenses');
    await owner.getByRole('button', { name: 'Record an expense' }).click();
    await owner.getByLabel('What was it for?').fill('Shop rent');
    await owner.getByLabel('Amount (Rs.)').fill('1500');
    await owner.getByLabel('Type of expense').selectOption('Rent');
    await owner.getByLabel('Paid from').selectOption('Bank');
    await owner.getByRole('button', { name: 'Save expense' }).click();
    await expect(owner.getByRole('dialog')).toHaveCount(0);
    await owner.goto('/admin/profit');
    await expect(owner.getByRole('region', { name: 'Sales less expenses' })).toContainText('−Rs. 500');
    await expect(owner.getByText(/Not recorded in this period: ingredients, salary, utilities/)).toBeVisible();
    await expect(owner.getByRole('region', { name: 'Margin on dishes' })).toContainText('Rs. 400');
    await picture(owner, 'profit');

    // A wrong expense is cancelled, never erased.
    await owner.goto('/admin/expenses');
    await owner.getByRole('button', { name: 'Cancel Shop rent' }).click();
    await owner.getByLabel('Reason').fill('Entered twice');
    await owner.getByRole('button', { name: 'Cancel the expense' }).click();
    await expect(owner.getByRole('listitem').filter({ hasText: 'Shop rent' })).toContainText('Cancelled by');
    await picture(owner, 'expenses');

    const manager = await place.signIn('manager');
    await manager.getByRole('button', { name: 'Money' }).click();
    await expect(manager.getByRole('link', { name: 'Daily finance' })).toBeVisible();
    await expect(manager.getByRole('link', { name: 'Profit' })).toHaveCount(0);
    await manager.goto('/admin/profit');
    await expect(manager).not.toHaveURL(/profit/);
    const cashier = await place.signIn('cashier');
    for (const path of ['finance', 'closing', 'profit']) {
      await cashier.goto(`/admin/${path}`);
      await expect(cashier).toHaveURL(/\/admin\/orders/);
    }
  });

  test('one bill in two ways: paid, checked later, refunded and closed', async ({ place }) => {
    const till = await place.token('cashier');
    const { _id: drawer } = await place.api(till, 'POST', '/api/shifts', { openingFloat: 1000 });
    const cashier = await place.signIn('cashier');
    const split = async (reference, received) => {
      await cashier.goto('/admin/counter');
      await cashier.getByRole('button', { name: /^Karahi/ }).click();
      await cashier.getByRole('button', { name: 'One more Karahi' }).click();
      await cashier.getByRole('button', { name: 'Pay now' }).click();
      const dialog = cashier.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Split the bill' }).click();
      const [first, second] = [dialog.getByRole('group', { name: 'Payment 1' }), dialog.getByRole('group', { name: 'Payment 2' })];
      await first.getByLabel('Amount (Rs.)').fill('400');
      await first.getByLabel(/Cash from the guest/).fill('500');
      await expect(first.getByText('Give back')).toContainText('Rs. 100');
      await expect(dialog.getByText('Rs. 600 still to divide')).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Record payments' })).toBeDisabled();
      await second.getByRole('button', { name: /Use the rest/ }).click();
      await second.getByLabel('Payment reference').fill(reference);
      if (received) await second.getByRole('checkbox').check();
      await picture(cashier, 'split');
      await dialog.getByRole('button', { name: 'Record payments' }).click();
      await expect(cashier.getByRole('button', { name: 'Next order' })).toBeVisible();
      await expect(cashier.getByText('Give back Rs. 100')).toBeVisible();
      return place.lastOrder();
    };
    const paid = await split('SPLIT-1', true);
    expect([paid.isPaid, paid.paidAmount]).toEqual([true, 1000]);

    // The second bill's transfer is checked later; until then only the cash counts.
    const open = await split('SPLIT-2', false);
    expect([open.isPaid, open.paidAmount]).toEqual([false, 400]);
    await cashier.goto('/admin/payments');
    const row = cashier.getByRole('listitem').filter({ hasText: 'SPLIT-2' });
    await expect(row).toContainText('part of Rs. 1,000');
    await row.getByRole('button', { name: 'Not found' }).click();
    await cashier.getByLabel(/^Reason/).fill('Nothing arrived');
    await cashier.getByRole('button', { name: 'Reject this payment' }).click();
    await expect(cashier.getByRole('dialog')).toHaveCount(0);
    await cashier.goto('/admin/counter');
    await expect(cashier.getByText('Rs. 600 to pay')).toBeVisible();
    await cashier.getByRole('button', { name: 'Take payment' }).click();
    await cashier.getByLabel(/Cash from the guest/).fill('600');
    await cashier.getByRole('button', { name: 'Record payment', exact: true }).click();
    await expect.poll(async () => (await place.order(open)).isPaid).toBe(true);

    // The whole first bill goes back: cash from the drawer, the rest by transfer.
    const manager = await place.signIn('manager');
    await manager.goto('/admin/payments');
    await manager.getByRole('button', { name: /^All payments/ }).click();
    await manager.getByRole('listitem').filter({ hasText: 'SPLIT-1' }).getByRole('button', { name: 'Refund', exact: true }).click();
    const refund = manager.getByRole('dialog');
    await expect(refund.getByRole('button', { name: 'Everything, Rs. 1,000' })).toHaveAttribute('aria-pressed', 'true');
    await refund.getByRole('group', { name: /^Cash/ }).getByLabel('From which drawer?').selectOption(drawer);
    await expect(refund.getByRole('group', { name: /^EasyPaisa/ }).getByLabel('Sent from')).toHaveValue('EasyPaisa');
    await refund.getByLabel('Reason').fill('Guest was not happy');
    await picture(manager, 'split-refund');
    await refund.getByRole('button', { name: 'Record refund of Rs. 1,000' }).click();
    await expect(refund).toHaveCount(0);
    expect(await place.order(paid)).toMatchObject({ paymentStatus: 'refunded', refundedAmount: 1000 });

    // Drawer: 1000 + 400 + 400 + 600 - 400. Wallet: 600 in, 600 out.
    const shut = await place.api(till, 'POST', '/api/shifts/current/close', { countedCash: 2000 });
    expect(shut.difference).toBe(0);
    await manager.goto('/admin/closing');
    await expect(manager.getByText('Recorded here: Rs. 600 in, Rs. 600 out')).toBeVisible();
    await manager.getByRole('button', { name: 'Compare', exact: true }).click();
    await manager.getByLabel('Money received (Rs.)').fill('600');
    await manager.getByLabel('Money sent (Rs.)').fill('600');
    await manager.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(manager.getByText('Compared', { exact: true })).toBeVisible();
    await manager.getByLabel(/To leave it open/).fill('Still being cooked');
    await manager.getByRole('button', { name: 'Close the day' }).click();
    await manager.getByRole('button', { name: 'Close and lock the day' }).click();
    await expect(manager.getByRole('heading', { name: /is closed/ })).toBeVisible();
    const [closing] = await place.db('DayClose').find().lean();
    expect(closing.figures.sales).toMatchObject({ received: 2000, refunds: 1000, net: 1000 });
    expect(closing.figures.cash.difference).toBe(0);
  });

  test('the finance pages fit a phone', async ({ place }) => {
    const till = await place.token('cashier');
    await place.api(till, 'POST', '/api/shifts', { openingFloat: 500 });
    await sell(place, till, { method: 'cash', tendered: 1000 });
    await sell(place, till, { method: 'EasyPaisa', reference: 'TRX-1', received: true });
    const owner = await place.signIn('admin', { viewport: { width: 360, height: 740 } });
    for (const path of ['finance', 'expenses', 'closing', 'profit']) {
      await owner.goto(`/admin/${path}`);
      await expect(owner.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(owner.locator('.dx-skeleton')).toHaveCount(0);
      expect(await owner.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${path} fits the screen`).toBeLessThanOrEqual(0);
      await picture(owner, `phone-${path}`);
    }
    await owner.setViewportSize({ width: 1280, height: 900 });
    await owner.goto('/admin/finance');
    await expect(owner.getByText('Sales of the last 7 days')).toBeVisible();
    await picture(owner, 'finance');
  });
});
