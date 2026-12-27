// Choices on a dish (toppings, extras), menus with hours, and categories.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, person } = require('./helpers/restaurant');
const { menuIsOn } = require('../services/menuRules');

const karachi = { timezone: 'Asia/Karachi', businessDayStartHour: 0 };
const at = (iso) => new Date(iso); // Karachi is five hours ahead of UTC

describe('Menu hours', () => {
  test('a menu is on during its hours and days, and can pass midnight', () => {
    const breakfast = { isActive: true, days: [], from: '07:00', to: '11:00' };
    assert.deepEqual(['2026-03-02T01:59:00Z', '2026-03-02T02:00:00Z', '2026-03-02T05:59:00Z', '2026-03-02T06:00:00Z'].map((t) => menuIsOn(breakfast, at(t), karachi)), [false, true, true, false]);
    const friday = { isActive: true, days: [5], from: '20:00', to: '02:00' }; // 2026-03-06 is a Friday
    assert.deepEqual(['2026-03-06T14:59:00Z', '2026-03-06T15:00:00Z', '2026-03-06T20:59:00Z', '2026-03-06T21:00:00Z', '2026-03-05T20:00:00Z'].map((t) => menuIsOn(friday, at(t), karachi)), [false, true, true, false, false]);
    assert.equal(menuIsOn({ isActive: true, days: [], from: '', to: '' }, at('2026-03-02T01:00:00Z'), karachi), true);
    assert.equal(menuIsOn({ isActive: false, days: [], from: '', to: '' }, at('2026-03-02T01:00:00Z'), karachi), false);
  });
});

describe('Menu', { skip: real ? false : skipNote }, () => {
  let place; let cashier; let manager; let pizza;
  const GROUPS = [
    { name: 'Crust', type: 'single', required: true, options: [{ name: 'Thin', price: 0 }, { name: 'Stuffed', price: 150 }] },
    { name: 'Toppings', type: 'multiple', required: false, options: [{ name: 'Olives', price: 50 }, { name: 'Chicken', price: 120 }, { name: 'Tuna', price: 90, isAvailable: false }] },
  ];
  beforeEach(async () => {
    place = await open();
    cashier = await person('cashier');
    manager = await person('manager');
    pizza = await ok(as(manager, 'POST', '/api/products', {
      name: 'Pizza', category: 'Main', description: 'Baked', hasVariants: true, variants: [{ name: 'Small', price: 500 }, { name: 'Large', price: 900 }], variationGroups: GROUPS,
    }));
  });
  const choose = (...pairs) => pairs.map(([groupName, optionName]) => ({ groupName, optionName, price: 0 }));
  const quote = (selectedOptions, fields = {}) => as(cashier, 'POST', '/api/pos/quote', { orderItems: [{ product: pizza._id, qty: 2, variantName: 'Large', selectedOptions, ...fields }] });

  describe('Choices', () => {
    test('the server prices the size and every choice, whatever the app sent', async () => {
      const { items, itemsPrice } = await ok(quote(choose(['Crust', 'Stuffed'], ['Toppings', 'Olives'], ['Toppings', 'Chicken'])));
      assert.deepEqual([items[0].price, items[0].optionsPrice, itemsPrice], [1220, 320, 2440]);
      assert.deepEqual(items[0].selectedOptions.map((o) => [o.groupName, o.optionName, o.price]), [['Crust', 'Stuffed', 150], ['Toppings', 'Olives', 50], ['Toppings', 'Chicken', 120]]);
    });

    test('an online order charges and keeps them, and the kitchen sees them', async () => {
      const order = await place.order({ items: [{ product: pizza._id, qty: 1, variantName: 'Small', selectedOptions: choose(['Crust', 'Thin'], ['Toppings', 'Olives']) }] });
      assert.equal(order.itemsPrice, 550);
      const [ticket] = await ok(as(place.chef, 'GET', '/api/chef/orders'));
      assert.deepEqual(ticket.orderItems[0].selectedOptions.map((o) => o.optionName), ['Thin', 'Olives']);
      const again = await ok(as(place.customer, 'POST', '/api/orders/reorder', { orderId: order._id }));
      assert.deepEqual([again.cartItems[0].price, again.warnings], [550, []]);
    });

    test('missing, unknown, doubled or sold-out choices are refused', async () => {
      for (const wrong of [[], choose(['Toppings', 'Olives']), choose(['Crust', 'Gold']), choose(['Sauce', 'Hot']), choose(['Crust', 'Thin'], ['Crust', 'Stuffed']),
        choose(['Crust', 'Thin'], ['Toppings', 'Olives'], ['Toppings', 'Olives']), choose(['Crust', 'Thin'], ['Toppings', 'Tuna'])]) {
        assert.equal(await status(quote(wrong)), 400, JSON.stringify(wrong));
      }
    });

    test('a deal lowers the dish, not the extras', async () => {
      await ok(as(place.admin, 'POST', '/api/deals', { title: 'Half', description: 'x', discountPercentage: 50, productId: pizza._id, isActive: true }));
      const { items } = await ok(quote(choose(['Crust', 'Stuffed'])));
      assert.equal(items[0].price, 600);
    });

    test('groups are checked when saved, and kept when an update leaves them out', async () => {
      const save = (variationGroups) => as(manager, 'PUT', `/api/products/${pizza._id}`, { variationGroups });
      for (const wrong of [[{ name: '', options: [{ name: 'a', price: 1 }] }], [{ name: 'A', options: [] }], [{ name: 'A', options: [{ name: 'a', price: -1 }] }],
        [{ name: 'A', options: [{ name: 'a', price: 1 }, { name: ' A ', price: 2 }] }], [GROUPS[0], GROUPS[0]], 'none']) {
        assert.equal(await status(save(wrong)), 400, JSON.stringify(wrong));
      }
      await ok(as(manager, 'PUT', `/api/products/${pizza._id}`, { description: 'Stone baked' }));
      assert.equal((await ok(as(null, 'GET', `/api/products/${pizza._id}`))).variationGroups.length, 2);
      await ok(save([{ ...GROUPS[0], options: [{ name: 'Thin', price: 10 }] }]));
      const { entries } = await ok(as(place.admin, 'GET', '/api/audit?area=menu'));
      assert.match(entries[0].summary, /Stuffed 150.*Thin 10/);
    });

    test('money for extras has no known cost, so profit says so', async () => {
      await ok(as(place.admin, 'PUT', `/api/finance/dish-costs/${pizza._id}`, { variantName: 'Large', cost: 400 }));
      await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 0 }));
      await ok(as(cashier, 'POST', '/api/pos/orders', {
        orderItems: [{ product: pizza._id, qty: 1, variantName: 'Large', selectedOptions: choose(['Crust', 'Stuffed']) }], orderType: 'pickup', payment: { method: 'cash' },
      }));
      const { dishes } = await ok(as(place.admin, 'GET', '/api/finance/profit'));
      assert.deepEqual([dishes.rows[0].sales, dishes.costedSales, dishes.uncostedSales, dishes.margin], [1050, 900, 150, 500]);
    });
  });

  describe('Item codes', () => {
    test('a dish has a short code of its own', async () => {
      await ok(as(manager, 'PUT', `/api/products/${pizza._id}`, { code: ' p1 ' }));
      assert.equal((await ok(as(null, 'GET', `/api/products/${pizza._id}`))).code, 'P1');
      assert.equal(await status(as(manager, 'PUT', `/api/products/${place.dish._id}`, { code: 'P1' })), 409);
      await ok(as(manager, 'PUT', `/api/products/${pizza._id}`, { code: '' }));
      await ok(as(manager, 'PUT', `/api/products/${place.dish._id}`, { code: 'P1' }));
    });
  });

  describe('Menus', () => {
    // Hours that never include the present moment, or always do.
    const clock = (hours) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(Date.now() + hours * 3600 * 1000));
    const later = { from: clock(3), to: clock(5) };
    const now = { from: clock(-2), to: clock(2) };
    const create = (fields, who = manager) => as(who, 'POST', '/api/menus', { name: 'Breakfast', products: [pizza._id], ...fields });

    test('a dish on a menu can be ordered only while that menu is on', async () => {
      const menu = await ok(create(later));
      const good = choose(['Crust', 'Thin']);
      const refused = await quote(good);
      assert.equal(refused.status, 400);
      assert.match(refused.body.message, /Pizza.*not served now/);
      const listed = async () => (await ok(as(null, 'GET', '/api/products'))).map((p) => [p.name, p.isServed, Boolean(p.servedWhen)]);
      assert.deepEqual(new Set(await listed()), new Set([['Karahi', true, false], ['Pizza', false, true]].map((x) => x)));
      await ok(as(manager, 'PUT', `/api/menus/${menu._id}`, now));
      await ok(quote(good));
      await ok(as(manager, 'PUT', `/api/menus/${menu._id}`, { isActive: false }));
      assert.equal(await status(quote(good)), 400);
      await ok(create({ name: 'All day' }));
      await ok(quote(good), 'one menu that is on is enough');
    });

    test('menus are checked, and only managers change them', async () => {
      await ok(create({}));
      assert.equal(await status(create({})), 409, 'the name is taken');
      for (const wrong of [{ name: '' }, { from: '7' }, { from: '07:00' }, { from: '07:00', to: '07:00' }, { days: [7] }, { products: ['x'] }]) assert.equal(await status(create({ name: 'Other', ...wrong })), 400, JSON.stringify(wrong));
      assert.equal(await status(create({ name: 'Other' }, cashier)), 403);
      const [menu] = await ok(as(manager, 'GET', '/api/menus'));
      assert.deepEqual([menu.name, menu.isOn, menu.products], ['Breakfast', true, [pizza._id]]);
      await ok(as(manager, 'DELETE', `/api/menus/${menu._id}`));
      assert.deepEqual(await ok(as(manager, 'GET', '/api/menus')), []);
    });
  });

  describe('Categories', () => {
    test('renaming one takes its dishes and deals along', async () => {
      await ok(as(manager, 'POST', '/api/categories', { name: 'Main' }));
      await ok(as(manager, 'POST', '/api/categories', { name: 'Drinks' }));
      await ok(as(place.admin, 'POST', '/api/deals', { title: 'Main deal', description: 'x', discountPercentage: 10, category: 'Main', isActive: true }));
      await ok(as(manager, 'PUT', '/api/categories/Main', { name: 'Mains' }));
      assert.deepEqual((await ok(as(null, 'GET', '/api/products'))).map((p) => p.category), ['Mains', 'Mains']);
      assert.equal((await ok(as(null, 'GET', '/api/deals')))[0].category, 'Mains');
      assert.deepEqual((await ok(as(null, 'GET', '/api/categories'))).map((c) => c.name).sort(), ['Drinks', 'Mains']);
      assert.equal(await status(as(manager, 'PUT', '/api/categories/Mains', { name: 'Drinks' })), 409);
      assert.equal(await status(as(cashier, 'PUT', '/api/categories/Mains', { name: 'Food' })), 403);
    });

    test('a category with dishes cannot be deleted', async () => {
      assert.equal(await status(as(manager, 'DELETE', '/api/categories/Main')), 409);
      await ok(as(manager, 'POST', '/api/categories', { name: 'Empty' }));
      await ok(as(manager, 'DELETE', '/api/categories/Empty'));
    });
  });

  test('an old order still opens after its dish and choices are gone', async () => {
    const order = await place.order({ items: [{ product: pizza._id, qty: 1, variantName: 'Small', selectedOptions: choose(['Crust', 'Stuffed']) }] });
    await ok(as(manager, 'DELETE', `/api/products/${pizza._id}`));
    assert.equal((await load(order._id)).orderItems[0].selectedOptions[0].price, 150);
  });
});
