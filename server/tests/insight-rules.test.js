// What the Insights pages say, and when they stay quiet. No database.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { datesOf, cut } = require('../services/insightPeriod');
const { findInsights, headline, driverOf, groupDishes } = require('../services/insightRules');

const pair = (now, before) => ({ now, before });
const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

describe('Periods', () => {
  test('every period is compared with the same weekdays, and never overlaps itself', () => {
    for (const period of ['today', 'yesterday', '7d', '28d', '84d', 'month']) {
      const p = datesOf({ period }, '2026-12-28');
      assert.equal(weekday(p.from), weekday(p.previous.from), period);
      assert.equal(weekday(p.to), weekday(p.previous.to), period);
      assert.ok(p.previous.to < p.from, period);
    }
    assert.deepEqual(datesOf({ period: '7d' }, '2026-12-28').previous, { from: '2026-12-15', to: '2026-12-21' });
    assert.deepEqual(datesOf({}, '2026-12-28').from, '2026-12-01');
  });

  test('wrong dates are refused; the future is cut off', () => {
    const custom = (from, to) => () => datesOf({ period: 'custom', from, to }, '2026-12-28');
    assert.throws(custom('2026-12-10', '2026-12-01'), /end date/);
    assert.throws(custom('2026-02-31', '2026-03-01'), /Dates must look/);
    assert.throws(custom(undefined, '2026-03-01'), /Dates must look/);
    assert.throws(custom('2027-01-01', '2027-01-02'), /not begun/);
    assert.throws(custom('2024-01-01', '2026-01-01'), /one year/);
    assert.throws(() => datesOf({ period: 'constructor' }, '2026-12-28'), /Unknown period/);
    assert.equal(custom('2026-12-20', '2027-01-10')().to, '2026-12-28');
  });

  test('a chart has hours, days or weeks, and no day is left out', () => {
    const days = (n) => Array.from({ length: n }, (_, i) => ({ day: String(i), start: new Date(i * 86400000), end: new Date((i + 1) * 86400000) }));
    assert.deepEqual([cut(days(1)).unit, cut(days(1)).buckets.length], ['hour', 24]);
    assert.deepEqual([cut(days(28)).unit, cut(days(28)).buckets.length], ['day', 28]);
    const weeks = cut(days(100));
    assert.deepEqual([weeks.unit, weeks.buckets.length], ['week', 15]);
    assert.deepEqual(weeks.buckets.at(-1).end, new Date(100 * 86400000));
  });
});

const trade = (fields) => ({ sales: pair(10000, 10000), bills: pair(100, 100), channels: [], ...fields });
const ids = (figures) => findInsights(figures).map((i) => i.id);

describe('Insights', () => {
  test('the headline says what moved and why', () => {
    assert.equal(headline(trade({ sales: pair(0, 0), bills: pair(0, 0) })), 'No bills were paid in this period.');
    assert.equal(headline(trade({ sales: pair(500, 0), bills: pair(1, 0) })), 'You sold Rs. 500 on 1 bill.');
    assert.match(headline(trade({ sales: pair(10100, 10000) })), /steady/);
    assert.equal(headline(trade({ sales: pair(8000, 10000), bills: pair(80, 100) })), 'Sales are 20% lower than on the same weekdays before, mostly from fewer bills.');
    assert.equal(headline(trade({ sales: pair(12000, 10000) })), 'Sales are 20% higher than on the same weekdays before, mostly from larger bills.');
    const channels = [{ key: 'delivery', sales: pair(2000, 4000), bills: pair(20, 40) }, { key: 'dine-in', sales: pair(6000, 6000), bills: pair(60, 60) }];
    assert.match(headline(trade({ sales: pair(8000, 10000), bills: pair(80, 100), channels })), /fewer delivery bills/);
  });

  test('a cause that pushes the other way is never named', () => {
    assert.equal(driverOf({ sales: pair(100, 100), bills: pair(5, 10) }), null);
    assert.equal(driverOf({ sales: pair(100, 0), bills: pair(5, 0) }), null);
  });

  test('few bills prove nothing', () => {
    assert.deepEqual(ids({ trade: trade({ sales: pair(500, 1000), bills: pair(5, 10) }) }), []);
    assert.deepEqual(ids({ trade: trade({ sales: pair(5000, 10000), bills: pair(50, 100) }) }), ['sales-down']);
    assert.deepEqual(ids({ service: { orders: 4, cancelled: 4, cancelledValue: 1, deliveries: 0, failed: 0, kitchen: { now: null, before: null, count: 0, countBefore: 0 } } }), []);
  });

  test('a weekday the restaurant is shut is not its quietest', () => {
    const weekdays = (quiet) => [quiet, 100, 100, 100, 100, 100, 100].map((average, i) => ({ name: `Day${i}`, average, days: 4 }));
    assert.deepEqual(ids({ trade: trade({ weekdays: weekdays(0) }) }), []);
    assert.deepEqual(ids({ trade: trade({ weekdays: weekdays(20) }) }), ['quiet-day']);
  });

  test('spending more than was sold is only said for four weeks or more', () => {
    const costs = (length) => ({ sales: pair(100, 0), expenses: pair(500, 0), leftOver: pair(-400, 0), missing: [], length });
    assert.deepEqual(ids({ costs: costs(7) }), []);
    assert.deepEqual(ids({ costs: costs(28) }), ['spent-more']);
  });

  test('the worst comes first, and each one says what it is, what it costs, what to do and on what basis', () => {
    const found = findInsights({
      trade: trade({ sales: pair(20000, 10000), bills: pair(200, 100) }),
      costs: { sales: pair(20000, 0), expenses: pair(30000, 0), leftOver: pair(-10000, 0), missing: ['Rent'], length: 28 },
      stock: { waste: 500, wasteBefore: 0, topCause: 'Spoiled', topWaste: { name: 'Milk', value: 300 }, gap: -200, sales: pair(20000, 0), prices: [{ name: 'Oil', rise: 0.2, extra: 50, now: 0.6, before: 0.5, per: 1000, unitName: 'litre' }], low: ['Rice'] },
      cash: { short: -120, drawers: 1 },
    });
    assert.deepEqual(found.map((i) => i.level), ['critical', 'warning', 'warning', 'warning', 'warning', 'warning', 'good', 'note']);
    for (const i of found) for (const key of ['title', 'impact', 'advice', 'link', 'action', 'basis']) assert.ok(i[key], `${i.id} has ${key}`);
    assert.match(found.find((i) => i.id === 'price-rise').detail, /Rs\. 600 a litre, up from Rs\. 500/);
  });

  test('dishes are grouped by popularity and margin, and not at all with too little to go on', () => {
    const dish = (name, qty, portionMargin, margin = qty * portionMargin) => ({ name, qty, portionMargin, margin, portionCost: 100, price: 100 + portionMargin, menuPrice: 100 + portionMargin });
    const { rows, limits } = groupDishes([dish('Star', 100, 300), dish('Thin', 100, 20), dish('Hidden', 10, 400), dish('Weak', 10, 10), { name: 'No cost', qty: 50, margin: null }]);
    assert.deepEqual(rows.map((r) => r.group), ['star', 'thin', 'hidden', 'weak', null]);
    assert.equal(limits.popular, 38.5);
    assert.equal(groupDishes([dish('A', 100, 5), dish('B', 100, 5)]).limits, null);
    const found = findInsights({ dishes: { rows, uncostedShare: 0.5 } });
    assert.deepEqual(found.map((i) => i.id).sort(), ['hidden-earner', 'no-cost', 'thin-margin']);
    const losing = findInsights({ dishes: { rows: [dish('Loss', 10, -20)], uncostedShare: 0 } });
    assert.deepEqual([losing[0].id, losing[0].level, losing[0].size], ['below-cost', 'critical', 200]);
    assert.match(losing[0].advice, /Raise the price above Rs\. 100/);
  });
});
