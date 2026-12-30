// Ingredients from the supplier to the plate, through the real screens.
const { test, expect } = require('../restaurant');

const ingredients = async (place, list) => {
  const token = await place.token('manager');
  const saved = {};
  for (const [name, unit, quantity, cost, lowAt] of list) saved[name] = await place.api(token, 'POST', '/api/stock/ingredients', { name, unit, quantity, cost, lowAt });
  return saved;
};
const quantity = async (place, name) => (await place.db('Ingredient').findOne({ name }).lean())?.quantity;

test('an order to a supplier, a lighter delivery, and the payment', async ({ place }) => {
  await ingredients(place, [['Chicken', 'g', 500, 400, 2000]]);
  const manager = await place.signIn('manager');
  await manager.goto('/admin/stock?tab=buying');
  await manager.getByRole('link', { name: 'Go to suppliers' }).click();
  await manager.getByRole('button', { name: 'Add supplier' }).click();
  await manager.getByLabel('Name', { exact: true }).fill('Akbar Traders');
  await manager.getByRole('button', { name: 'Save supplier' }).click();
  await expect(manager.getByRole('listitem', { name: 'Akbar Traders' })).toContainText('Nothing owed');

  await manager.getByRole('link', { name: 'Buying' }).click();
  await manager.getByRole('button', { name: 'New order' }).click();
  let form = manager.getByRole('dialog');
  await form.getByLabel('Supplier', { exact: true }).selectOption({ label: 'Akbar Traders' });
  await form.getByRole('button', { name: /Add what is running low/ }).click();
  await form.getByLabel('Amount of Chicken', { exact: true }).fill('10');
  await form.getByRole('button', { name: 'Save order' }).click();
  await expect(manager.getByRole('dialog')).toContainText('Chicken: 10 kg');
  await expect(manager.getByRole('link', { name: 'Open WhatsApp' })).toHaveAttribute('href', /wa\.me\/\?text=Order%20PO-0001/);
  await manager.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await quantity(place, 'Chicken')).toBe(500);

  await manager.getByRole('button', { name: 'PO-0001 arrived' }).click();
  form = manager.getByRole('dialog');
  await expect(form.getByLabel('Amount of Chicken', { exact: true })).toHaveValue('10');
  await form.getByLabel('Amount of Chicken', { exact: true }).fill('9.5');
  await form.getByLabel('Price of Chicken (Rs.)').fill('7600');
  await expect(form).toContainText('Rs. 800 a kg');
  await form.getByLabel(/Nothing more is coming/).check();
  await form.getByRole('button', { name: 'Save delivery' }).click();
  await manager.getByRole('link', { name: 'Pay now' }).click();
  form = manager.getByRole('dialog');
  await expect(form.getByLabel('Amount (Rs.)')).toHaveValue('7600');
  await form.getByLabel('Amount (Rs.)').fill('5000');
  await form.getByLabel('Paid from').selectOption('Bank');
  await form.getByRole('button', { name: 'Save payment' }).click();
  await expect(manager.getByRole('dialog')).toHaveCount(0);
  await expect(manager.getByRole('listitem', { name: 'Akbar Traders' })).toContainText('You owe Rs. 2,600');
  expect(await quantity(place, 'Chicken')).toBe(10000);

  await manager.goto('/admin/expenses');
  await expect(manager.getByText('Paid Akbar Traders')).toBeVisible();
  await manager.goto('/admin/stock?tab=buying');
  await expect(manager.getByRole('listitem', { name: 'PO-0001' })).toContainText('Delivered');
  await manager.getByRole('button', { name: /Cancel the delivery/ }).click();
  await manager.getByLabel('Reason').fill('Entered twice');
  await manager.getByRole('button', { name: 'Cancel the delivery', exact: true }).click();
  await expect(manager.getByRole('listitem', { name: 'PO-0001' })).toContainText('Waiting');
  expect(await quantity(place, 'Chicken')).toBe(500);
});

test('a recipe takes from the stock, warns once it is low and gives the owner a margin', async ({ place }) => {
  await ingredients(place, [['Chicken', 'g', 1000, 800, 700], ['Oil', 'ml', 2000, 1000]]);
  const manager = await place.signIn('manager');
  await manager.goto('/admin/stock?tab=recipes');
  await manager.getByRole('button', { name: 'Add the recipe of Karahi' }).click();
  const form = manager.getByRole('dialog');
  await form.getByLabel('Add to One portion').selectOption({ label: 'Chicken' });
  await form.getByLabel('Chicken', { exact: true }).fill('250');
  await form.getByLabel('Add to One portion').selectOption({ label: 'Oil' });
  await form.getByLabel('Oil', { exact: true }).fill('50');
  await form.getByRole('button', { name: 'Save recipe' }).click();
  await expect(manager.getByRole('listitem', { name: 'Karahi' })).toContainText('250 g Chicken, 50 ml Oil');
  await expect(manager.getByRole('listitem', { name: 'Karahi' })).not.toContainText('Rs.');

  const admin = await place.signIn('admin');
  await place.buy(await place.customer(), { qty: 2 });
  await expect.poll(() => quantity(place, 'Chicken')).toBe(500);
  await admin.getByRole('button', { name: /notification/i }).first().click();
  await expect(admin.getByText('Chicken is running low: 500 g left.')).toHaveCount(1);
  await manager.goto('/admin/stock');
  await expect(manager.getByRole('status')).toContainText('Chicken (500 g)');
  await admin.goto('/admin/profit');
  await expect(admin.getByRole('region', { name: 'What dishes cost' })).toContainText('From the recipe');
  await expect(admin.getByRole('region', { name: 'What dishes cost' })).toContainText('Rs. 225');
});

test('the kitchen records waste and a count, and the manager sees what is missing', async ({ place }) => {
  await ingredients(place, [['Milk', 'ml', 5000, 1000], ['Meat', 'g', 10000, 20000]]);
  const chef = await place.signIn('chef', { viewport: { width: 390, height: 800 } });
  await chef.goto('/chef/stock');
  await expect(chef.getByRole('listitem', { name: 'Meat' })).toContainText('10 kg');
  await expect(chef.getByText(/Rs/)).toHaveCount(0);
  await chef.getByRole('button', { name: 'Waste Milk' }).click();
  await chef.getByLabel('How much was thrown away?').fill('1.5');
  await expect(chef.getByRole('button', { name: 'Record waste' })).toBeDisabled();
  await chef.getByRole('button', { name: 'Spoiled' }).click();
  await chef.getByRole('button', { name: 'Record waste' }).click();
  await expect(chef.getByRole('listitem', { name: 'Milk' })).toContainText('3.5 litres');

  const manager = await place.signIn('manager');
  await manager.goto('/admin/stock');
  await manager.getByRole('button', { name: 'Count stock' }).click();
  await manager.getByLabel('Add an ingredient').selectOption({ label: 'Meat' });
  await manager.getByRole('spinbutton', { name: 'Meat' }).fill('9');
  await manager.getByRole('button', { name: 'Save the count' }).click();
  await expect(manager.getByRole('dialog')).toContainText('1 kg missing');
  await expect(manager.getByRole('dialog')).toContainText('Rs. 2,000');
  await manager.getByRole('button', { name: 'Done' }).click();
  await manager.getByRole('link', { name: 'Waste and gaps' }).click();
  await expect(manager.getByRole('region', { name: 'Thrown away', exact: true })).toContainText('Rs. 300');
  await expect(manager.getByRole('region', { name: 'Found by counting' })).toContainText('Rs. 2,000');
  await expect(manager.getByRole('row', { name: /Meat/ })).toContainText('1 kg missing');
});
