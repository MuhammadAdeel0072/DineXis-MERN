// Slice C on a real MongoDB: counted stock.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, cook, tally, mongoose } = require('./helpers/restaurant');

describe('Stock', { skip: real ? false : skipNote }, () => {
  let place;
  beforeEach(async () => { place = await open(); });
  const url = (dish, rest) => `/api/inventory/${dish._id}/${rest}`;
  const track = (dish, count) => ok(as(place.admin, 'PUT', url(dish, 'tracking'), { trackStock: true, count }));
  const left = async (dish = place.dish) => (await require('../models/Product').findById(dish._id).lean()).countInStock;
  const movements = (dish = place.dish) => require('../models/StockMovement').find({ product: dish._id }).sort({ _id: 1 }).lean();
  const assertAddsUp = async (dish = place.dish) => {
    const sum = (await movements(dish)).reduce((total, m) => total + m.change, 0);
    assert.equal(sum, await left(dish), 'the count equals the sum of all movements');
  };

  test('dishes are not counted unless someone turns it on, so nothing changes for today\'s menu', async () => {
    await place.order({ qty: 5 });
    assert.equal(await left(), 0);
    assert.equal((await movements()).length, 0);
  });

  test('ordering takes stock once, even though the order passes through several steps', async () => {
    await track(place.dish, 10);
    const { _id } = await place.order({ items: [{ product: String(place.dish._id), qty: 2 }, { product: String(place.dish._id), qty: 1, notes: 'mild' }] });
    await ok(as(place.admin, 'PUT', `/api/orders/${_id}/status`, { status: 'RECEIVED' }));
    await cook(place, _id);
    assert.equal(await left(), 7);
    assert.deepEqual((await movements()).map((m) => [m.type, m.change, m.balanceAfter]), [['opening', 10, 10], ['sale', -3, 7]]);
    await assertAddsUp();
  });

  test('twenty customers ordering the last five: five succeed and the count stops at zero', async () => {
    await track(place.dish, 5);
    const all = await Promise.all(Array.from({ length: 20 }, () => place.tryOrder()));
    assert.deepEqual(tally(all), { 201: 5, 409: 15 });
    assert.equal(await left(), 0);
    await assertAddsUp();
  });

  test('when one dish of an order is short, nothing at all is taken', async () => {
    const naan = await place.product({ name: 'Naan' });
    await track(place.dish, 10);
    await track(naan, 1);
    const res = await place.tryOrder({ items: [{ product: String(place.dish._id), qty: 1 }, { product: String(naan._id), qty: 2 }] });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /1.*Naan/);
    assert.deepEqual([await left(), await left(naan)], [10, 1]);
    assert.equal(await mongoose.connection.collection('orders').countDocuments({}), 0);
  });

  test('one checkout sent twice at once takes stock once', async () => {
    await track(place.dish, 10);
    await Promise.all([1, 2, 3].map(() => place.tryOrder({ requestId: 'same' })));
    assert.equal(await left(), 9);
  });

  test('cancelling before cooking puts the food back once; after cooking it is recorded as waste', async () => {
    await track(place.dish, 10);
    const early = await place.order({ qty: 2 });
    const cancel = (id) => as(place.admin, 'POST', `/api/orders/${id}/cancel`, { reason: 'Customer called' });
    await Promise.all([cancel(early._id), cancel(early._id), cancel(early._id)]);
    assert.equal(await left(), 10);

    const cooked = await place.order({ qty: 3 });
    await ok(as(place.chef, 'PUT', `/api/orders/${cooked._id}/start`));
    await ok(cancel(cooked._id));
    assert.equal(await left(), 7);
    const last = (await movements()).at(-1);
    assert.deepEqual([last.type, last.quantity, last.change], ['waste', 3, 0]);
    await assertAddsUp();
  });

  test('deliveries, waste and recounts need a reason and are recorded with who did it', async () => {
    await track(place.dish, 10);
    const adjust = (body, by = place.admin) => as(by, 'POST', url(place.dish, 'adjustments'), body);
    await ok(adjust({ type: 'received', quantity: 5, reason: 'Morning delivery' }));
    await ok(adjust({ type: 'waste', quantity: 2, reason: 'Dropped' }));
    await ok(adjust({ type: 'count', quantity: 12, reason: 'Evening count' }));
    assert.equal(await left(), 12);
    assert.equal(await status(adjust({ type: 'waste', quantity: 1 })), 400);
    assert.equal(await status(adjust({ type: 'waste', quantity: 99, reason: 'More than there is' })), 409);
    assert.equal(await status(adjust({ type: 'received', quantity: -5, reason: 'Negative' })), 400);
    assert.equal(await status(adjust({ type: 'sale', quantity: 1, reason: 'Not a manual type' })), 400);
    assert.equal(await status(adjust({ type: 'received', quantity: 5, reason: 'Not allowed' }, place.chef)), 403);
    assert.equal(String((await movements()).at(-1).by), place.admin.id);
    await assertAddsUp();
    const page = await ok(as(place.admin, 'GET', `/api/inventory/movements?product=${place.dish._id}&limit=2`));
    assert.deepEqual([page.total, page.pages, page.movements.length, page.movements[0].type], [4, 2, 2, 'adjustment']);
  });

  test('adjusting while customers order loses neither change', async () => {
    await track(place.dish, 20);
    await Promise.all([
      ...Array.from({ length: 6 }, () => place.order()),
      ...Array.from({ length: 4 }, () => ok(as(place.admin, 'POST', url(place.dish, 'adjustments'), { type: 'received', quantity: 1, reason: 'One box' }))),
    ]);
    assert.equal(await left(), 18);
    await assertAddsUp();
  });

  test('editing a dish does not reset its count', async () => {
    await track(place.dish, 10);
    await ok(as(place.admin, 'PUT', `/api/products/${place.dish._id}`, { name: 'Karahi special', countInStock: 500 }));
    assert.equal(await left(), 10);
  });

  test('a meal-plan order takes stock when it goes to the kitchen, not when it is planned', async () => {
    await track(place.dish, 1);
    const { insertedId } = await mongoose.connection.collection('orders').insertOne({
      user: new mongoose.Types.ObjectId(place.customer.id), orderNumber: 'DX-700001', status: 'SCHEDULED', orderType: 'delivery',
      totalPrice: 0, paymentMethod: 'Wallet', isPaid: true, statusHistory: [], shippingAddress: { phoneNumber: '1', address: 'x' },
      orderItems: [{ name: 'Karahi', qty: 3, image: 'x', price: 1, product: place.dish._id, status: 'pending' }],
    });
    await ok(as(place.admin, 'PUT', `/api/orders/${insertedId}/status`, { status: 'RECEIVED' }));
    assert.equal(await left(), -2, 'a promised meal is not refused: the shortage is shown');
    await assertAddsUp();
  });

  test('a sold-out dish cannot be reordered and shows in the staff list as low', async () => {
    const order = await place.order();
    await track(place.dish, 0);
    const again = await ok(as(place.customer, 'POST', '/api/orders/reorder', { orderId: order._id }));
    assert.deepEqual([again.cartItems.length, again.warnings.length], [0, 1]);
    const [row] = await ok(as(place.admin, 'GET', '/api/inventory'));
    assert.deepEqual([row.trackStock, row.countInStock, row.isLow], [true, 0, true]);
  });
});
