// Phase 8D: the points ledger, rewards, refunds, expiry, friends and campaigns.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, person, cook, deliver, mongoose } = require('./helpers/restaurant');

describe('The loyalty program', { skip: real ? false : skipNote }, () => {
  let place; let loyalty; let base;
  const db = (name) => mongoose.connection.db.collection(name);
  const oid = (id) => new mongoose.Types.ObjectId(id);
  beforeEach(async () => {
    place = await open();
    loyalty = require('../services/LoyaltyService');
    base = (await ok(as(place.admin, 'GET', '/api/loyalty/program'))).program;
  });
  const program = (body) => ok(as(place.admin, 'PUT', '/api/loyalty/program', body));
  const mine = (who = place.customer) => ok(as(who, 'GET', '/api/loyalty/me'));
  const points = async (who) => (await mine(who)).loyaltyPoints;
  const give = (who, amount) => ok(as(place.admin, 'POST', `/api/loyalty/customers/${who.id}/adjust`, { points: amount, reason: 'For the test' }));
  const finish = async (order) => { await cook(place, order._id); await deliver(place, order._id); return load(order._id); };
  const refund = (order, amount) => ok(as(place.admin, 'POST', `/api/payments/orders/${order._id}/refund`, { reason: 'Cold food', method: 'transfer', account: 'EasyPaisa', amount }));
  const REWARD = { name: 'Rs 100 off', points: 50, value: 100, minOrder: 200 };
  const reward = async (fields = {}) => (await program({ rewards: [{ ...REWARD, ...fields }] })).program.rewards[0];
  const sound = async () => assert.deepEqual(await loyalty.findDifferences(), [], 'every balance is the sum of its history');
  const types = async (who) => (await mine(who)).transactions.map((t) => [t.type, t.points]).reverse();

  test('without any settings, points work as before', async () => {
    assert.deepEqual([base.rupeesPerPoint, base.expiryMonths, base.rewards, base.referral.active], [10, 0, [], false]);
    const order = await finish(await place.order());
    assert.deepEqual([order.loyaltyPointsEarned, await points()], [Math.floor(order.totalPrice / 10), Math.floor(order.totalPrice / 10)]);
    await sound();
  });

  test('a balance from before the history becomes its first line, once', async () => {
    await db('users').updateOne({ _id: oid(place.customer.id) }, { $set: { loyaltyPoints: 700, loyaltyTier: 'Silver' } });
    await Promise.all([give(place.customer, 5), give(place.customer, 5)]);
    const status1 = await mine();
    assert.deepEqual([status1.loyaltyPoints, status1.loyaltyTier, (await types())[0]], [710, 'Silver', ['opening', 700]]);
    assert.equal((await types()).length, 3);
    await sound();
  });

  test('the migration shows first, changes no balance, and can run twice', async () => {
    const { migrate } = require('../scripts/migrateLoyalty');
    const other = await person('customer', 'other');
    await db('users').updateOne({ _id: oid(place.customer.id) }, { $set: { loyaltyPoints: 700 } });
    await db('users').updateOne({ _id: oid(other.id) }, { $set: { loyaltyPoints: 40 } });
    const say = () => {};
    assert.deepEqual((({ waiting, changed }) => [waiting, changed])(await migrate({ say })), [2, 0]);
    assert.equal(await db('loyaltytransactions').countDocuments(), 0);
    const done = await migrate({ apply: true, say });
    assert.deepEqual([done.changed, done.before, done.after, done.wrong], [2, 740, 740, []]);
    assert.equal((await migrate({ apply: true, say })).changed, 0);
    assert.deepEqual([await points(), await points(other)], [700, 40]);
  });

  test('a reward lowers the food before tax and takes the points once', async () => {
    await ok(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 10 }));
    await give(place.customer, 60);
    const { _id: rewardId } = await reward();
    const body = { orderItems: [{ product: String(place.dish._id), qty: 1 }], paymentMethod: 'cod', shippingAddress: { phoneNumber: '03001112222', address: 'Street 1' }, rewardId };
    const quote = await ok(as(place.customer, 'POST', '/api/orders/quote', body));
    const order = await place.order({ rewardId, orderItems: body.orderItems });
    const now = await load(order._id);
    assert.deepEqual([quote.discount, quote.totalPrice, now.discount, now.taxPrice, now.reward.points, now.totalPrice], [100, now.totalPrice, 100, 40, 50, 440 + now.shippingPrice]);
    assert.equal(await points(), 10);
    assert.equal((await place.tryOrder({ rewardId, orderItems: body.orderItems })).status, 409, 'not enough left');
    await sound();
  });

  test('two orders at once cannot spend the same points', async () => {
    await give(place.customer, 60);
    const { _id: rewardId } = await reward();
    const all = await Promise.all([1, 2, 3].map(() => place.tryOrder({ rewardId })));
    assert.deepEqual([all.filter((r) => r.status === 201).length, await points()], [1, 10]);
    await sound();
  });

  test('a reward is refused when it does not fit', async () => {
    await give(place.customer, 1000);
    const { _id: rewardId } = await reward({ minOrder: 5000 });
    assert.equal((await place.tryOrder({ rewardId })).status, 400);
    assert.equal((await place.tryOrder({ rewardId: String(new mongoose.Types.ObjectId()) })).status, 400);
    assert.equal((await place.tryOrder({ rewardId: { $ne: null } })).status, 400);
    const big = await reward({ value: 100000, minOrder: 0 });
    assert.equal((await place.tryOrder({ rewardId: big._id })).status, 400, 'food is never free or below zero');
    assert.equal(await points(), 1000);
  });

  test('a cancelled order gives the reward’s points back, once', async () => {
    await give(place.customer, 60);
    const { _id: rewardId } = await reward();
    const order = await place.order({ rewardId });
    await ok(as(place.admin, 'PUT', `/api/orders/${order._id}/status`, { status: 'CANCELLED', reason: 'Closed' }));
    assert.deepEqual([await points(), (await load(order._id)).rewardReturned], [60, true]);
    await sound();
  });

  test('refunds take back their share of the points; the last one takes the rest and returns the reward', async () => {
    await give(place.customer, 60);
    const { _id: rewardId } = await reward();
    const order = await finish(await place.order({ rewardId }));
    const earned = order.loyaltyPointsEarned;
    assert.equal(await points(), 10 + earned);
    const half = Math.round(order.totalPrice / 2);
    await refund(order, half);
    const after = await points();
    assert.equal(after, 10 + earned - Math.floor((earned * half) / order.totalPrice));
    await refund(order, order.totalPrice - half);
    assert.equal(await points(), 60);
    await sound();
  });

  test('points already spent: the balance goes below zero, and new points fill it first', async () => {
    const order = await finish(await place.order());
    await give(place.customer, -(await points()));
    await refund(order, order.totalPrice);
    assert.equal(await points(), -order.loyaltyPointsEarned);
    const next = await finish(await place.order());
    assert.equal(await points(), next.loyaltyPointsEarned - order.loyaltyPointsEarned);
    await sound();
  });

  test('an order from before the history is refunded by the same rule', async () => {
    const order = await finish(await place.order());
    await db('orders').updateOne({ _id: oid(order._id) }, { $unset: { loyaltyBase: 1 } });
    await refund(order, order.totalPrice);
    assert.equal(await points(), 0);
  });

  test('points expire when their time is up, the oldest first, and only what is left', async () => {
    await program({ expiryMonths: 1 });
    await give(place.customer, 100);
    await db('loyaltytransactions').updateMany({}, { $set: { expiresAt: new Date(Date.now() + 1000) } });
    await give(place.customer, 40);
    await give(place.customer, -30);
    const next = await mine();
    assert.equal(next.expiresNext.points, 70);
    assert.equal(await loyalty.expirePoints(new Date(Date.now() + 5000)), 70);
    assert.equal(await loyalty.expirePoints(new Date(Date.now() + 5000)), 0);
    assert.equal(await points(), 40);
    await sound();
  });

  test('a campaign gives more on its days, for orders that are large enough', async () => {
    const today = (await ok(as(null, 'GET', '/api/settings'))).businessDate;
    await program({ campaigns: [{ name: 'Double week', from: today, to: today, times: 2, bonus: 5, minOrder: 100 }, { name: 'Over', from: '2020-01-01', to: '2020-01-02', times: 10 }] });
    const order = await finish(await place.order());
    assert.equal(order.loyaltyPointsEarned, Math.floor(order.totalPrice / 10) * 2 + 5);
    assert.match((await mine()).transactions[0].description, /Double week/);
  });

  test('a higher tier earns more, and spending points does not lower it', async () => {
    await program({ tiers: { ...base.tiers, Silver: { from: 10, extra: 50 } } });
    const first = await finish(await place.order());
    assert.equal((await mine()).loyaltyTier, 'Silver');
    await give(place.customer, -(await points()));
    assert.equal((await mine()).loyaltyTier, 'Silver');
    const second = await finish(await place.order());
    assert.equal(second.loyaltyPointsEarned, Math.floor((first.totalPrice / 10) * 1.5));
  });

  test('inviting a friend: both get points for the first order, once, and lose them with a full refund', async () => {
    await program({ referral: { active: true, forFriend: 30, forReferrer: 50, minOrder: 100 } });
    const friend = await person('customer', 'friend');
    const { referral } = await mine();
    const join = (who, code) => as(who, 'POST', '/api/loyalty/join', { code });
    assert.equal(await status(join(place.customer, referral.code)), 400, 'not yourself');
    assert.equal(await status(join(friend, 'NOTHING')), 404);
    assert.equal(await status(join(friend, { $ne: null })), 404);
    await ok(join(friend, referral.code.toLowerCase()));
    assert.equal(await status(join(friend, referral.code)), 409);
    const circle = (await mine(friend)).referral.code;
    assert.equal(await status(join(place.customer, circle)), 409, 'not each other');
    const order = await finish(await place.order({}, friend));
    await finish(await place.order({}, friend));
    assert.equal(await points(), 50);
    assert.equal(await points(friend), 30 + order.loyaltyPointsEarned * 2);
    await refund(order, order.totalPrice);
    assert.deepEqual([await points(), await points(friend)], [0, order.loyaltyPointsEarned]);
    await sound();
    assert.equal(await status(join(place.customer, circle)), 409);
  });

  test('only the owner sets the rules and corrects points, with a reason, and it is recorded', async () => {
    const manager = await person('manager');
    for (const who of [manager, place.customer, place.chef]) {
      assert.equal(await status(as(who, 'PUT', '/api/loyalty/program', { rupeesPerPoint: 1 })), 403);
      assert.equal(await status(as(who, 'POST', `/api/loyalty/customers/${place.customer.id}/adjust`, { points: 5, reason: 'Please' })), 403);
      assert.equal(await status(as(who, 'GET', `/api/loyalty/customers/${place.customer.id}`)), 403);
    }
    const adjust = (body) => as(place.admin, 'POST', `/api/loyalty/customers/${place.customer.id}/adjust`, body);
    assert.equal(await status(adjust({ points: 5 })), 400);
    assert.equal(await status(adjust({ points: 1.5, reason: 'Half' })), 400);
    assert.equal(await status(adjust({ points: -5, reason: 'Too many' })), 409);
    const twice = { points: 5, reason: 'Late food', requestId: 'one' };
    await Promise.all([adjust(twice), adjust(twice)]);
    assert.equal(await points(), 5);
    const bad = [{ rupeesPerPoint: 0 }, { expiryMonths: -1 }, { tiers: { ...base.tiers, Gold: { from: 1, extra: 0 } } }, { rewards: [{ name: 'x', points: 0, value: 5 }] }, { campaigns: [{ name: 'Backwards', from: '2026-02-02', to: '2026-02-01', times: 2 }] }];
    for (const body of bad) assert.equal(await status(as(place.admin, 'PUT', '/api/loyalty/program', body)), 400, JSON.stringify(body));
    await program({ rupeesPerPoint: 20 });
    const actions = (await db('auditlogs').find({ action: /^loyalty/ }).toArray()).map((a) => a.action).sort();
    assert.deepEqual(actions, ['loyalty.adjusted', 'loyalty.program']);
  });
});
