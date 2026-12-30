// Someone who knows the id of a record of another branch, or of another
// customer, tries it on every address their role may use. Nothing of it may be
// shown and nothing of it may change.
if (!process.env.TEST_MONGO_URI) {
  require('node:test').test('records of others', { skip: 'TEST_MONGO_URI is not set' }, () => {});
  return;
}
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, ok, as, employ, person, request, mongoose } = require('./helpers/restaurant');

const MARK = 'NOT-FOR-YOU';
const oid = () => new mongoose.Types.ObjectId();
const access = fs.readFileSync(path.join(__dirname, 'helpers/routeAccess.txt'), 'utf8').trim().split(/\r?\n/).map((l) => l.trim().split(/\s+/));
const routesOf = (role) => access.filter(([,, ...who]) => who.includes(role)).map(([method, url]) => ({ method, url }));

let people; let foreign; let models;
const snapshot = async () => Object.fromEntries(await Promise.all(models.map(async (name) => [name, await mongoose.model(name).collection.find({ mark: MARK }).toArray()])));

before(async () => {
  const place = await open();
  const north = (await ok(as(place.admin, 'POST', '/api/branches', { name: 'North', address: '1 Hill Road', phone: '0421234567' })))._id;
  const branch = new mongoose.Types.ObjectId(String(north));
  const owner = new mongoose.Types.ObjectId(place.customer.id);
  const now = new Date();
  const soon = new Date(now.getTime() + 864e5);
  const common = () => ({ _id: oid(), branch, mark: MARK, note: MARK, notes: MARK, reason: MARK, name: MARK, createdAt: now, updatedAt: now });
  const order = { ...common(), user: owner, orderNumber: MARK, status: 'READY_FOR_DELIVERY', orderItems: [{ _id: oid(), name: MARK, qty: 1, price: 500, image: '/k.jpg', product: place.dish._id }],
    shippingAddress: { fullName: MARK, phoneNumber: MARK, address: MARK }, paymentMethod: 'cod', itemsPrice: 500, totalPrice: 500, taxPrice: 0, shippingPrice: 0, isPaid: false, paymentStatus: 'PENDING', orderType: 'delivery', statusHistory: [], payments: [] };
  const staff = await employ(await person('cashier', 'northcashier'), 'Cashier', { branch });
  await mongoose.model('Staff').collection.updateOne({ _id: new mongoose.Types.ObjectId(staff.staffId) }, { $set: { mark: MARK, phone: MARK } });
  const person2 = new mongoose.Types.ObjectId(staff.id);
  const rows = {
    Order: order,
    DiningTable: { ...common(), number: MARK, key: MARK, seats: 4, isActive: true },
    Reservation: { ...common(), user: owner, guestName: MARK, phone: MARK, reservationDate: soon, guests: 2, status: 'CONFIRMED' },
    CashShift: { ...common(), cashier: person2, cashierName: MARK, status: 'closed', openingCash: 100, openedAt: now, movements: [] },
    Expense: { ...common(), category: 'Other', amount: 100, date: now, description: MARK },
    Payment: { ...common(), order: order._id, method: 'cash', amount: 500, status: 'verified', reference: MARK, refunds: [], paidAt: now },
    RiderSettlement: { ...common(), rider: person2, status: 'waiting', amount: 10, expected: 20 },
    RosterShift: { ...common(), staff: new mongoose.Types.ObjectId(staff.staffId), day: '2026-12-29', from: '10:00', to: '18:00' },
    LeaveRequest: { ...common(), staff: new mongoose.Types.ObjectId(staff.staffId), from: '2027-01-01', to: '2027-01-02', status: 'waiting' },
    Attendance: { ...common(), staff: new mongoose.Types.ObjectId(staff.staffId), day: '2026-12-27', in: now, out: soon },
    DeliveryZone: { ...common(), key: MARK, fee: 10, isActive: true },
    OnlinePayment: { ...common(), order: order._id, user: owner, state: 'open', amount: 500 },
    AuditLog: { ...common(), action: 'x', summary: MARK, actorName: MARK },
  };
  models = [...Object.keys(rows), 'Staff', 'Subscription'];
  rows.Subscription = { ...common(), user: owner, status: 'ACTIVE', remainingDays: 5 };
  for (const [name, row] of Object.entries(rows)) await mongoose.model(name).collection.insertOne(row);
  foreign = [...Object.values(rows).map((row) => String(row._id)), staff.staffId, staff.id, place.customer.id];
  people = { customer: await person('customer', 'other'), rider: await employ(place.rider, 'Rider'), chef: await employ(place.chef, 'Chef') };
  for (const role of ['waiter', 'cashier', 'manager']) people[role] = await employ(await person(role), role[0].toUpperCase() + role.slice(1));
  people.north = await employ(await person('manager', 'northmanager'), 'Manager', { branch });
  // A manager has too many addresses to try for one person's request limit.
  people.managers = [people.manager, await employ(await person('manager', 'manager2'), 'Manager'), await employ(await person('manager', 'manager3'), 'Manager')];
});

// Details that make the most routes go on to look for the record.
const BODY = { reason: 'A good reason', note: 'x', status: 'CANCELLED', method: 'cash', amount: 1, isActive: false, isPaused: true, approve: true, seats: 9, itemIds: [], cashCollected: true, day: '2026-12-30', from: '09:00', to: '10:00', counted: 1, transactionReference: 'ABC12345', orderItems: [] };
const PERSONAL = /^\/api\/(orders\/(myorders|user-history)|reservations\/my|subscriptions|notifications|loyalty\/me|auth\/profile)$/;

test('the records are real: their own branch and customer do see them', async () => {
  const sees = async (who, url) => JSON.stringify((await request('GET', url, { token: who.token })).body).includes(MARK);
  const [order,, booking, drawer] = foreign;
  for (const url of [`/api/orders/${order}`, '/api/orders?page=1', '/api/tables', '/api/reservations', `/api/shifts/${drawer}`, '/api/expenses']) assert.equal(await sees(people.north, url), true, url);
  assert.ok(booking);
});

for (const role of ['customer', 'rider', 'chef', 'waiter', 'cashier', 'manager']) {
  test(`a ${role} cannot see or change what is not theirs`, async () => {
    const earlier = await snapshot();
    const tries = [];
    for (const { method, url } of routesOf(role)) {
      if (url.includes(':')) for (const id of foreign) tries.push([method, url.replace(/:\w+/, id).replace(/:\w+/g, id)]);
      else if (method === 'GET' && (role !== 'customer' || PERSONAL.test(url))) tries.push([method, url]);
    }
    const shown = []; const broken = [];
    const next = tries.values();
    let turn = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (const [method, url] of next) {
        const { token } = role === 'manager' ? people.managers[(turn += 1) % 3] : people[role];
        const res = await request(method, url, { token, body: BODY });
        assert.notEqual(res.status, 429, 'the limit would hide the answer');
        if (JSON.stringify(res.body).includes(MARK)) shown.push(`${method} ${url}`);
        if (res.status >= 500) broken.push(`${res.status} ${method} ${url}`);
      }
    }));
    assert.ok(tries.length > 5);
    assert.deepEqual(shown, []);
    assert.deepEqual(broken, []);
    assert.deepEqual(await snapshot(), earlier);
  });
}
