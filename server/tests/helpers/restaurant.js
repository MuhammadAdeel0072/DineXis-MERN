// A small restaurant for tests that need a real MongoDB. Each test file calls
// `open()` before each test, then acts through the public API only.
const assert = require('node:assert/strict');
const app = require('./testApp');

const real = Boolean(process.env.TEST_MONGO_URI);
const skipNote = 'TEST_MONGO_URI is not set (see real-mongo.test.js)';
const TRANSFER = 'EasyPaisa';

const person = async (role, name = role) => {
  const email = `${name}@example.test`;
  const user = await app.User.create({
    firstName: name, email, password: `${name}-password`, role, phoneNumber: `0300${String(++person.count).padStart(7, '0')}`,
  });
  const { body } = await app.login(email, `${name}-password`);
  assert.ok(body.token, `setup: ${name} signs in`);
  return { id: String(user._id), token: body.token, email, name };
};
person.count = 0;

const as = (who, method, url, body) => app.request(method, url, { token: who?.token, body, ...(who?.branch && { headers: { 'x-branch': who.branch } }) });

/** The staff record behind a login, as staff who were invited have. */
const employ = async (who, role, fields = {}) => {
  const staff = await app.Staff.create({ name: who.name, email: who.email, phone: '03001234567', role, ...fields });
  return { ...who, staffId: String(staff._id) };
};

const open = async () => {
  await app.reset();
  const Product = require('../../models/Product');
  const place = {
    admin: await person('admin'), chef: await person('chef'), rider: await person('rider'), customer: await person('customer'),
    product: (fields = {}) => Product.create({
      name: 'Karahi', image: '/k.jpg', description: 'Test dish', category: 'Main', price: 500, ...fields,
    }),
  };
  place.dish = await place.product();
  place.order = async (fields = {}, by = place.customer) => {
    const res = await place.tryOrder(fields, by);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body;
  };
  place.tryOrder = ({ dish = place.dish, qty = 1, items, ...fields } = {}, by = place.customer) => as(by, 'POST', '/api/orders', {
    orderItems: items || [{ product: String(dish._id), qty }],
    shippingAddress: { phoneNumber: '03001112222', address: 'House 1, Street 2' },
    paymentMethod: 'cod',
    ...fields,
  });
  return place;
};

const ok = async (promise) => {
  const res = await promise;
  assert.ok(res.status < 300, `${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
};
const status = async (promise) => (await promise).status;
const load = (id) => require('../../models/Order').findById(id).lean();
const cook = async (place, id) => {
  await ok(as(place.chef, 'PUT', `/api/orders/${id}/start`));
  return ok(as(place.chef, 'PUT', `/api/orders/${id}/ready`));
};
const deliver = async (place, id, rider = place.rider) => {
  for (const step of ['claim', 'accept', 'pickup', 'arrived']) await ok(as(rider, 'POST', `/api/rider/${step}/${id}`));
  return ok(as(rider, 'POST', `/api/rider/delivered/${id}`, { cashCollected: true }));
};
const tally = (responses) => {
  const counts = {};
  for (const r of responses) counts[r.status] = (counts[r.status] || 0) + 1;
  return counts;
};

module.exports = { ...app, real, skipNote, TRANSFER, person, as, employ, open, ok, status, load, cook, deliver, tally };
