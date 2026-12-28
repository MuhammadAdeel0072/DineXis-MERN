// The figures behind the Insights pages. Money comes from salesService,
// expenseService and profitService, so a rupee here is the same rupee as in
// Daily Finance, Profit and Reports. Nothing is estimated: what is not known
// is null, and the pages say so.
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const Product = require('../models/Product');
const Review = require('../models/Review');
const Recipe = require('../models/Recipe');
const Ingredient = require('../models/Ingredient');
const Purchase = require('../models/Purchase');
const CashShift = require('../models/CashShift');
const User = require('../models/User');
const { moneyMoved, summarise } = require('./salesService');
const { expenseFigures } = require('./expenseService');
const { dishFigures, listDishCosts, USUAL } = require('./profitService');
const { stockReport } = require('./ingredientService');
const { owedToSuppliers } = require('./supplierService');
const { compareBranches, isOnePart, hasBranches } = require('./branchService');
const { currentBranch } = require('./branchScope');
const { can } = require('./permissions');
const { localClock, businessDate } = require('./businessDay');
const { isDelivery, FAILURE_REASONS } = require('./orderRules');
const { findInsights, headline, groupDishes } = require('./insightRules');
const { httpError } = require('./httpError');
const { round } = require('./money');

const HOUR = 3600 * 1000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const CHANNELS = ['dine-in', 'takeaway', 'delivery', 'online'];

const channelOf = (order) => {
  if (!order) return 'takeaway';
  if (isDelivery(order)) return 'delivery';
  if (order.orderType === 'dine-in') return 'dine-in';
  return order.source === 'counter' ? 'takeaway' : 'online';
};
const during = ({ start, end }) => ({ $gte: start, $lt: end });
const pair = (now, before) => ({ now, before });
const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
};
const average = (values) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null);
const shareOf = (part, whole) => (whole > 0 ? part / whole : null);
const isShown = (user) => ({ owner: can(user, 'owner'), stock: can(user, 'stock.manage'), cash: can(user, 'shifts.manage'), feedback: can(user, 'feedback.manage') });

/** Which piece of the period a moment is in; -1 when it is in none. */
const indexIn = (pieces, at) => {
  let low = 0; let high = pieces.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (at < pieces[middle].start) high = middle - 1;
    else if (at >= pieces[middle].end) low = middle + 1;
    else return middle;
  }
  return -1;
};

// --- Sales ---

/** Everything paid and given back in a range, each with the order it was for. */
const loadTrade = async (range) => {
  const moved = await moneyMoved(range);
  const ids = [...new Set([...moved.paid, ...moved.refunds].map((m) => String(m.order)))];
  const orders = new Map((await Order.find({ _id: { $in: ids } }).select('orderNumber orderType source tableLabel user shippingAddress.fullName status createdAt').lean()).map((o) => [String(o._id), o]));
  const entry = (m, value, isRefund) => ({ id: String(m.order), order: orders.get(String(m.order)), at: m.at, value, isRefund, amount: m.amount });
  const entries = [
    ...moved.paid.map((m) => entry(m, m.amount - m.tax, false)), ...moved.refunds.map((m) => entry(m, m.tax - m.amount, true)),
  ].map((e) => ({ ...e, channel: channelOf(e.order) }));
  const summary = summarise(moved);
  return { moved, orders, entries, summary, sales: summary.net, bills: new Set(entries.filter((e) => !e.isRefund).map((e) => e.id)).size };
};

const seriesOf = (entries, buckets) => {
  const values = buckets.map(() => ({ sales: 0, bills: new Set() }));
  for (const e of entries) {
    const at = indexIn(buckets, e.at);
    if (at < 0) continue;
    values[at].sales += e.value;
    if (!e.isRefund) values[at].bills.add(e.id);
  }
  return values.map((v) => ({ sales: round(v.sales), bills: v.bills.size }));
};

/** The period and the earlier one, piece by piece. Hours still to come are null. */
const chartOf = (period, now, before) => {
  const { chart, chartBefore, range, previous } = period;
  const [mine, theirs] = [seriesOf(now, chart.buckets), seriesOf(before, chartBefore.buckets)];
  const reached = period.view.isLive ? period.now : range.end;
  const points = chart.buckets.map((b, i) => {
    const old = chartBefore.buckets[i];
    return {
      key: b.key, ...(b.to && { to: b.to }), beforeKey: old?.key ?? null,
      sales: b.start < reached ? mine[i].sales : null, bills: b.start < reached ? mine[i].bills : null,
      before: old && old.start < previous.end ? theirs[i].sales : null, billsBefore: old && old.start < previous.end ? theirs[i].bills : null,
      ...(b.start < reached && b.end > reached && { soFar: true }),
    };
  });
  if (chart.unit !== 'hour') return { unit: chart.unit, points };
  // Only the hours in which something was sold, on either day.
  const label = (at) => `${String(localClock(at, period.settings).minute / 60 | 0).padStart(2, '0')}:00`;
  const busy = points.map((p) => Boolean(p.sales || p.before || p.bills || p.billsBefore));
  const [first, last] = [busy.indexOf(true), busy.lastIndexOf(true)];
  return { unit: 'hour', points: first < 0 ? [] : points.slice(first, last + 1).map((p) => ({ ...p, label: label(new Date(p.key)) })) };
};

const channelsOf = (now, before) => CHANNELS.map((key) => {
  const [mine, theirs] = [now.entries.filter((e) => e.channel === key), before.entries.filter((e) => e.channel === key)];
  const sum = (list) => round(list.reduce((total, e) => total + e.value, 0));
  const bills = (list) => new Set(list.filter((e) => !e.isRefund).map((e) => e.id)).size;
  return { key, sales: pair(sum(mine), sum(theirs)), bills: pair(bills(mine), bills(theirs)) };
}).filter((c) => c.bills.now || c.bills.before || c.sales.now || c.sales.before);

const headOf = (now, before) => ({
  sales: pair(now.sales, before.sales),
  bills: pair(now.bills, before.bills),
  averageBill: pair(now.bills ? round(now.sales / now.bills) : null, before.bills ? round(before.sales / before.bills) : null),
});

/** Days that are over, so that a running day does not look like a bad one. */
const wholeDays = ({ days, now }) => days.filter((d) => d.end <= now);
const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

const weekdaysOf = (period, entries) => {
  const days = wholeDays(period);
  const totals = seriesOf(entries, days);
  return [1, 2, 3, 4, 5, 6, 0].map((weekday) => {
    const mine = totals.filter((_, i) => weekdayOf(days[i].day) === weekday);
    return { weekday, name: WEEKDAYS[weekday], days: mine.length, average: round(average(mine.map((t) => t.sales)) || 0) };
  }).filter((d) => d.days);
};

/** What a usual hour of each weekday sells. */
const busyHours = (period, entries) => {
  const days = wholeDays(period);
  const clocks = days.map((d) => localClock(d.start, period.settings).minute);
  const cells = new Map(); const seen = new Map(); const hours = new Set();
  for (const d of days) seen.set(weekdayOf(d.day), (seen.get(weekdayOf(d.day)) || 0) + 1);
  for (const e of entries) {
    const i = indexIn(days, e.at);
    if (i < 0) continue;
    const since = Math.floor((clocks[i] + (e.at - days[i].start) / 60000) / 60); // after midnight goes past 24
    const key = `${weekdayOf(days[i].day)}|${since}`;
    if (!cells.has(key)) cells.set(key, { sales: 0, bills: new Set() });
    cells.get(key).sales += e.value;
    if (!e.isRefund) cells.get(key).bills.add(e.id);
    hours.add(since);
  }
  if (!hours.size) return { hours: [], rows: [] };
  const [first, last] = [Math.min(...hours), Math.max(...hours)];
  const list = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return {
    hours: list.map((h) => h % 24),
    rows: [1, 2, 3, 4, 5, 6, 0].filter((w) => seen.has(w)).map((weekday) => ({
      weekday, name: WEEKDAYS[weekday], days: seen.get(weekday),
      cells: list.map((h) => {
        const cell = cells.get(`${weekday}|${h}`);
        return { sales: cell ? round(cell.sales / seen.get(weekday)) : 0, bills: cell ? round(cell.bills.size / seen.get(weekday)) : 0 };
      }),
    })),
  };
};

// --- Dishes ---

const dishKey = (d) => `${d.product}|${String(d.variantName || '').trim().toLowerCase()}`;

/** Every dish sold now or before. Costs and margins only for the owner. */
const dishRows = async (period, now, before, { owner }) => {
  const mine = await dishFigures(now.moved, period.range);
  const theirs = await dishFigures(before.moved, period.previous);
  const old = new Map(theirs.rows.map((r) => [dishKey(r), r]));
  const products = new Map((await Product.find({}).select('category price hasVariants variants').lean()).map((p) => [String(p._id), p]));
  const menuPrice = (d) => {
    const product = products.get(String(d.product));
    return (product?.hasVariants ? product.variants.find((v) => dishKey({ ...d, variantName: v.name }) === dishKey(d))?.price : product?.price) ?? null;
  };
  const row = (d, was) => {
    const known = owner && d.margin !== null && d.qty > 0;
    return {
      product: String(d.product), name: d.name, variantName: d.variantName, category: products.get(String(d.product))?.category || 'No longer on the menu', menuPrice: menuPrice(d),
      qty: d.qty, qtyBefore: was?.qty || 0, sales: d.sales, salesBefore: was?.sales || 0, price: d.qty > 0 ? round(d.sales / d.qty) : null,
      ...(owner && {
        cost: d.cost, margin: known ? d.margin : null,
        portionCost: known ? round(d.cost / d.qty) : null, portionMargin: known ? round(d.margin / d.qty) : null,
      }),
    };
  };
  const rows = mine.rows.map((d) => row(d, old.get(dishKey(d))));
  const sold = new Set(mine.rows.map(dishKey));
  // Sold before and not at all now: a dish that went missing is news too.
  for (const was of theirs.rows) if (!sold.has(dishKey(was)) && was.qty > 0) rows.push(row({ ...was, qty: 0, sales: 0, cost: null, margin: null }, was));
  const grouped = owner ? groupDishes(rows) : { rows, limits: null };
  const total = mine.costedSales + mine.uncostedSales;
  return {
    ...grouped,
    ...(owner && {
      foodShare: pair(shareOf(mine.cost, mine.costedSales), shareOf(theirs.cost, theirs.costedSales)), uncostedShare: shareOf(mine.uncostedSales, total) || 0,
      margin: mine.margin, costedSales: mine.costedSales,
    }),
  };
};

// --- Kitchen, deliveries and cancelled orders ---

const placed = (range) => ({ createdAt: during(range), isSubscriptionOrder: { $ne: true }, mergedInto: null });
const topOf = (map) => [...map.values()].sort((a, b) => b.count - a.count);
const tally = (map, key, label, value = 0) => {
  const row = map.get(key) || { reason: label, count: 0, value: 0 };
  row.count += 1; row.value = round(row.value + value);
  map.set(key, row);
};

const serviceOf = async (range, { settings } = {}) => {
  const orders = await Order.find(placed(range)).select('status totalPrice cancelReason').lean();
  const cancelled = orders.filter((o) => o.status === 'CANCELLED');
  const reasons = new Map();
  for (const o of cancelled) { const text = (o.cancelReason || 'No reason given').trim(); tally(reasons, text.toLowerCase(), text, o.totalPrice); }

  const cooked = await Order.find({ readyAt: during(range), preparationStartTime: { $exists: true }, isSubscriptionOrder: { $ne: true } }).select('readyAt preparationStartTime').lean();
  const minutes = cooked.map((o) => ({ at: o.preparationStartTime, took: (o.readyAt - o.preparationStartTime) / 60000 })).filter((m) => m.took > 0);

  const delivered = (await Order.find({ deliveredAt: during(range), isSubscriptionOrder: { $ne: true } }).select('orderType source createdAt deliveredAt estimatedDeliveryTime').lean()).filter(isDelivery);
  const promised = delivered.filter((o) => o.estimatedDeliveryTime);
  const attempts = (await Order.find({ 'deliveryFailures.at': during(range) }).select('deliveryFailures').lean())
    .flatMap((o) => o.deliveryFailures).filter((f) => f.at >= range.start && f.at < range.end);
  const failures = new Map();
  for (const f of attempts) tally(failures, f.reason, FAILURE_REASONS[f.reason] || f.reason);

  const byHour = new Map();
  if (settings) {
    for (const m of minutes) {
      const hour = Math.floor(localClock(m.at, settings).minute / 60);
      byHour.set(hour, [...(byHour.get(hour) || []), m.took]);
    }
  }
  const opens = settings?.businessDayStartHour || 0;
  return {
    orders: orders.length, cancelled: cancelled.length, cancelledValue: round(cancelled.reduce((sum, o) => sum + o.totalPrice, 0)), reasons: topOf(reasons),
    kitchen: { median: median(minutes.map((m) => m.took)), count: minutes.length },
    delivery: { median: median(delivered.map((o) => (o.deliveredAt - o.createdAt) / 60000)), count: delivered.length, promised: promised.length, late: promised.filter((o) => o.deliveredAt > o.estimatedDeliveryTime).length },
    failed: attempts.length, failures: topOf(failures),
    byHour: [...byHour].map(([hour, took]) => ({ hour, median: median(took), count: took.length })).sort((a, b) => ((a.hour - opens + 24) % 24) - ((b.hour - opens + 24) % 24)),
  };
};

// --- Guests ---

const paidOrders = { $or: [{ isPaid: true }, { paidAmount: { $gt: 0 } }], isSubscriptionOrder: { $ne: true }, user: { $exists: true, $ne: null } };
const customersOnly = async (ids) => new Set((await User.find({ _id: { $in: ids }, role: 'customer' }).select('_id').lean()).map((u) => String(u._id)));

/** Who has an account, and whether they had paid for an order before. */
const guestsOf = async (range, trade) => {
  const spent = new Map(); let without = 0;
  const bills = new Map();
  for (const e of trade.entries) {
    const user = e.order?.user && String(e.order.user);
    if (user) {
      spent.set(user, (spent.get(user) || 0) + e.value);
      if (!e.isRefund) bills.set(user, (bills.get(user) || new Set()).add(e.id));
    }
  }
  const customers = await customersOnly([...spent.keys()]);
  const known = [...bills.keys()].filter((id) => customers.has(id));
  without = trade.bills - known.reduce((sum, id) => sum + bills.get(id).size, 0);
  const earlier = new Set((await Order.find({ ...paidOrders, user: { $in: known }, createdAt: { $lt: range.start } }).distinct('user')).map(String));
  const group = (ids) => ({ guests: ids.length, bills: ids.reduce((sum, id) => sum + bills.get(id).size, 0), sales: round(ids.reduce((sum, id) => sum + spent.get(id), 0)) });
  return { ids: known, new: group(known.filter((id) => !earlier.has(id))), returning: group(known.filter((id) => earlier.has(id))), billsWithoutAccount: without };
};

/** Guests who came at least three times in the 12 weeks before, and not since. */
const lapsedGuests = async (period, ids) => {
  if (period.length < 28) return { count: 0, spent: 0, people: [] };
  const from = new Date(period.range.start.getTime() - 84 * 24 * HOUR);
  const orders = await Order.find({ ...paidOrders, createdAt: { $gte: from, $lt: period.range.start } }).select('user totalPrice refundedAmount createdAt').lean();
  const here = new Set(ids); const byUser = new Map();
  for (const o of orders) {
    const id = String(o.user);
    if (here.has(id)) continue;
    const row = byUser.get(id) || { id, orders: 0, spent: 0, last: o.createdAt };
    row.orders += 1; row.spent = round(row.spent + o.totalPrice - (o.refundedAmount || 0));
    if (o.createdAt > row.last) row.last = o.createdAt;
    byUser.set(id, row);
  }
  const regular = [...byUser.values()].filter((r) => r.orders >= 3).sort((a, b) => b.spent - a.spent);
  const users = new Map((await User.find({ _id: { $in: regular.map((r) => r.id) }, role: 'customer' }).select('firstName lastName').lean()).map((u) => [String(u._id), u]));
  const people = regular.filter((r) => users.has(r.id)).map((r) => ({ ...r, name: [users.get(r.id).firstName, users.get(r.id).lastName].filter(Boolean).join(' ') || 'Guest' }));
  return { count: people.length, spent: round(people.reduce((sum, p) => sum + p.spent, 0)), people: people.slice(0, 8) };
};

const ratingsOf = async (range) => {
  const reviews = await Review.find({ createdAt: during(range) }).select('rating reply status comment createdAt order').sort({ createdAt: -1 }).lean();
  const low = reviews.filter((r) => r.rating <= 2);
  return {
    average: reviews.length ? Math.round(average(reviews.map((r) => r.rating)) * 100) / 100 : null, count: reviews.length,
    stars: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: reviews.filter((r) => r.rating === stars).length })),
    unanswered: low.filter((r) => !r.reply && r.status !== 'archived').length,
    unhappy: reviews.filter((r) => r.rating <= 3 && r.comment).slice(0, 5).map((r) => ({ id: String(r._id), rating: r.rating, comment: r.comment, at: r.createdAt, answered: Boolean(r.reply) })),
  };
};

// --- Stock ---

const PER = { g: [1000, 'kilogram'], ml: [1000, 'litre'], piece: [1, 'piece'] };

/** What we last paid in the period, against the last price before it. */
const priceChanges = async ({ start, end }) => {
  const bought = await Purchase.find({ cancelledAt: null, createdAt: { $gte: new Date(start.getTime() - 180 * 24 * HOUR), $lt: end } }).sort({ createdAt: 1 }).select('createdAt lines').lean();
  const rows = new Map();
  for (const { createdAt, lines } of bought) {
    for (const l of lines) {
      if (!l.quantity) continue;
      const id = String(l.ingredient);
      const row = rows.get(id) || { id, name: l.name, unit: l.unit, before: null, now: null, bought: [] };
      row.name = l.name;
      if (createdAt < start) row.before = l.total / l.quantity;
      else { row.now = l.total / l.quantity; row.bought.push(l); }
      rows.set(id, row);
    }
  }
  return [...rows.values()].filter((r) => r.before && r.now !== null).map((r) => {
    const [per, unitName] = PER[r.unit] || [1, r.unit];
    return {
      id: r.id, name: r.name, unit: r.unit, per, unitName, before: r.before, now: r.now, rise: (r.now - r.before) / r.before,
      extra: round(r.bought.reduce((sum, l) => sum + l.total - l.quantity * r.before, 0)),
    };
  }).sort((a, b) => b.extra - a.extra);
};

const stockFigures = async (period) => {
  const [now, before, prices, low] = [
    await stockReport(period.range), await stockReport(period.previous), await priceChanges(period.range),
    await Ingredient.find({ inUse: true, lowAt: { $ne: null }, $expr: { $lte: ['$quantity', '$lowAt'] } }).sort({ name: 1 }).select('name').lean(),
  ];
  const [cause] = Object.entries(now.byCause).sort((a, b) => b[1] - a[1]);
  const top = [...now.rows].sort((a, b) => b.wasteValue - a.wasteValue)[0];
  return {
    waste: now.wasteValue, wasteBefore: before.wasteValue, byCause: now.byCause, topCause: cause?.[1] > 0 ? cause[0] : null,
    topWaste: top?.wasteValue > 0 ? { name: top.name, value: top.wasteValue } : null, gap: now.differenceValue, unpriced: now.unpriced,
    prices, low: low.map((i) => i.name),
  };
};

const costFigures = async (period, now, before) => {
  const [mine, theirs] = [await expenseFigures(period.range), await expenseFigures(period.previous)];
  return {
    expenses: pair(mine.total, theirs.total), leftOver: pair(round(now.sales - mine.total), round(before.sales - theirs.total)),
    byCategory: [...new Set([...Object.keys(mine.byCategory), ...Object.keys(theirs.byCategory)])]
      .map((category) => ({ category, now: mine.byCategory[category] || 0, before: theirs.byCategory[category] || 0 })).sort((a, b) => b.now - a.now),
    missing: USUAL.filter((category) => !(category in mine.byCategory)),
    // Without any expense before, the earlier result is not one.
    knewBefore: theirs.entries.length > 0,
  };
};

// --- The pages ---

/**
 * The earlier period only counts when the sales records cover all of it.
 * Measured against the last weeks of an empty book, any restaurant doubles.
 */
const fairly = async (period) => {
  const first = await Payment.findOne({ live: true, status: 'verified' }).sort({ paidAt: 1 }).select('paidAt').lean();
  if (!first || businessDate(first.paidAt, period.settings) <= period.previous.from) return period;
  return { ...period, previous: { ...period.previous, end: period.previous.start }, view: { ...period.view, previous: null } };
};

const loadBoth = async (period) => [await loadTrade(period.range), await loadTrade(period.previous)];

const overview = async (period, user) => {
  const shown = isShown(user);
  const [now, before] = await loadBoth(period);
  const onePart = await isOnePart();
  const head = headOf(now, before);
  const channels = channelsOf(now, before);
  const dishes = await dishRows(period, now, before, shown);
  const [service, serviceBefore] = [await serviceOf(period.range), await serviceOf(period.previous)];
  const [ratings, ratingsBefore] = [await ratingsOf(period.range), await ratingsOf(period.previous)];
  const costs = shown.owner ? await costFigures(period, now, before) : null;
  const guests = await guestsOf(period.range, now);
  // The shelves are shared by all branches, so they say nothing about one.
  const stock = shown.stock && !onePart ? await stockFigures(period) : null;
  const short = shown.cash ? await CashShift.find({ closedAt: during(period.range), status: { $ne: 'open' }, difference: { $lt: 0 } }).select('difference').lean() : [];

  const insights = findInsights({
    trade: { ...head, channels, weekdays: weekdaysOf(period, now.entries) },
    ...(shown.owner && { dishes, costs: { ...costs, sales: head.sales, length: period.length } }),
    ...(stock && { stock: { ...stock, sales: head.sales } }),
    service: {
      orders: service.orders, cancelled: service.cancelled, cancelledValue: service.cancelledValue, topReason: service.reasons[0], failed: service.failed, topFailure: service.failures[0],
      deliveries: service.delivery.count, kitchen: { now: service.kitchen.median, before: serviceBefore.kitchen.median, count: service.kitchen.count, countBefore: serviceBefore.kitchen.count },
    },
    ...(shown.feedback && { guests: {
      rating: ratings.average, ratingBefore: ratingsBefore.average, ratings: ratings.count, ratingsBefore: ratingsBefore.count, unanswered: ratings.unanswered, lapsed: await lapsedGuests(period, guests.ids),
    } }),
    ...(shown.cash && { cash: { short: round(short.reduce((sum, s) => sum + s.difference, 0)), drawers: short.length } }),
  });
  return {
    period: period.view, headline: headline({ ...head, channels, days: period.view.length }), ...head, channels, chart: chartOf(period, now.entries, before.entries), insights,
    cancelledShare: pair(shareOf(service.cancelled, service.orders), shareOf(serviceBefore.cancelled, serviceBefore.orders)), cancelled: service.cancelled,
    rating: { ...pair(ratings.average, ratingsBefore.average), count: ratings.count },
    ...(costs && { leftOver: { now: costs.leftOver.now, before: costs.knewBefore ? costs.leftOver.before : null }, missing: costs.missing, foodShare: dishes.foodShare }),
    bestSellers: dishes.rows.filter((d) => d.qty > 0).slice(0, 6).map(({ product, name, variantName, qty, sales, salesBefore }) => ({ product, name, variantName, qty, sales, salesBefore })),
  };
};

const sales = async (period) => {
  const [now, before] = await loadBoth(period);
  const { received, tax, refunds, net, byMethod } = now.summary;
  return {
    period: period.view, ...headOf(now, before), chart: chartOf(period, now.entries, before.entries), channels: channelsOf(now, before),
    busy: busyHours(period, now.entries), weekdays: weekdaysOf(period, now.entries), sum: { received, tax, refunds, net },
    methods: Object.entries(byMethod).map(([method, m]) => ({ method, bills: m.count, sales: m.net })).sort((a, b) => b.sales - a.sales),
  };
};

const PAGE = 15;
const bills = async (period, { channel, sort, page = 1 }) => {
  if (channel && !CHANNELS.includes(channel)) throw httpError(400, 'Unknown kind of order');
  const { entries } = await loadTrade(period.range);
  const rows = new Map();
  for (const e of entries) {
    if (channel && e.channel !== channel) continue;
    const row = rows.get(e.id) || { id: e.id, number: e.order?.orderNumber || '', channel: e.channel, name: e.order?.tableLabel ? `Table ${e.order.tableLabel}` : e.order?.shippingAddress?.fullName || '', at: e.at, sales: 0, refunded: 0 };
    row.sales = round(row.sales + e.value);
    if (e.isRefund) row.refunded = round(row.refunded + e.amount);
    rows.set(e.id, row);
  }
  const list = [...rows.values()].sort(sort === 'largest' ? (a, b) => b.sales - a.sales : (a, b) => b.at - a.at);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const at = Math.min(pages, Math.max(1, parseInt(page, 10) || 1));
  return { bills: list.slice((at - 1) * PAGE, at * PAGE), total: list.length, page: at, pages };
};

const menu = async (period, user) => {
  const shown = isShown(user);
  const [now, before] = await loadBoth(period);
  const dishes = await dishRows(period, now, before, shown);
  const categories = new Map();
  for (const d of dishes.rows) {
    const row = categories.get(d.category) || { category: d.category, qty: 0, sales: 0, before: 0 };
    row.qty = round(row.qty + d.qty); row.sales = round(row.sales + d.sales); row.before = round(row.before + d.salesBefore);
    categories.set(d.category, row);
  }
  return { period: period.view, dishes: dishes.rows, limits: dishes.limits, foodShare: dishes.foodShare, uncostedShare: dishes.uncostedShare, categories: [...categories.values()].sort((a, b) => b.sales - a.sales), seesCosts: shown.owner };
};

/** One dish over time and, for the owner, what makes it expensive. */
const dish = async (period, user, id, size) => {
  const product = mongoose.isValidObjectId(id) && await Product.findById(id).select('name price hasVariants variants').lean();
  if (!product) throw httpError(404, 'This dish is no longer on the menu');
  const same = (name) => String(name || '').trim().toLowerCase() === String(size || '').trim().toLowerCase();
  const { paid } = await moneyMoved(period.range);
  const orders = new Map((await Order.find({ _id: { $in: paid.map((p) => p.order) }, 'orderItems.product': product._id }).select('orderItems totalPrice').lean()).map((o) => [String(o._id), o]));
  const { unit, buckets } = period.chart;
  const points = buckets.map((b) => ({ key: b.key, ...(b.to && { to: b.to }), qty: b.start < period.now ? 0 : null }));
  for (const p of paid) {
    const order = orders.get(String(p.order));
    const at = order ? indexIn(buckets, p.at) : -1;
    if (at < 0) continue;
    const share = order.totalPrice ? p.amount / order.totalPrice : 1;
    for (const item of order.orderItems) if (String(item.product) === String(product._id) && same(item.variantName)) points[at].qty += item.qty * share;
  }
  const variant = product.hasVariants && product.variants?.find((v) => same(v.name));
  const result = {
    name: product.name, variantName: variant?.name, price: variant ? variant.price : product.price,
    chart: { unit, points: points.map((p) => ({ ...p, qty: p.qty === null ? null : round(p.qty), ...(unit === 'hour' && { label: `${String(Math.floor(localClock(new Date(p.key), period.settings).minute / 60)).padStart(2, '0')}:00` }) })) },
  };
  if (!isShown(user).owner) return result;
  const parts = (await Recipe.findOne({ product: product._id }).lean())?.parts || [];
  const lines = (parts.find((p) => !p.option && same(p.size)) || parts.find((p) => !p.option && !p.size))?.lines || [];
  const found = new Map((await Ingredient.find({ _id: { $in: lines.map((l) => l.ingredient) } }).lean()).map((i) => [String(i._id), i]));
  const own = (await listDishCosts()).find((d) => String(d.product) === String(product._id) && same(d.variantName));
  return {
    ...result, cost: own?.cost ?? own?.recipeCost ?? null, costFrom: (own?.cost ?? null) !== null ? 'owner' : 'recipe',
    ingredients: lines.map((l) => {
      const i = found.get(String(l.ingredient));
      return { name: i?.name || 'Unknown', cost: typeof i?.cost === 'number' ? round(i.cost * l.quantity) : null };
    }).sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1)),
  };
};

const costs = async (period, user) => {
  const [now, before] = await loadBoth(period);
  const onePart = await isOnePart();
  const figures = await costFigures(period, now, before);
  const { foodShare, uncostedShare } = await dishRows(period, now, before, isShown(user));
  return {
    period: period.view, sales: pair(now.sales, before.sales), ...figures, foodShare, uncostedShare, stock: onePart ? null : await stockFigures(period), owedToSuppliers: await owedToSuppliers(),
  };
};

const service = async (period) => ({ period: period.view, now: await serviceOf(period.range, period), before: await serviceOf(period.previous) });

const guests = async (period, user) => {
  const [now, before] = await loadBoth(period);
  const [mine, theirs] = [await guestsOf(period.range, now), await guestsOf(period.previous, before)];
  const { feedback } = isShown(user);
  const [ratings, ratingsBefore] = [await ratingsOf(period.range), await ratingsOf(period.previous)];
  const view = ({ ids, ...rest }) => ({ ...rest, guests: ids.length });
  return {
    period: period.view, now: view(mine), before: view(theirs),
    ratings: { ...ratings, before: ratingsBefore.average, ...(!feedback && { unhappy: [], unanswered: 0 }) }, seesFeedback: feedback,
    ...(feedback && { lapsed: await lapsedGuests(period, mine.ids) }),
  };
};

/** Side by side. Only for someone who is looking at the whole restaurant. */
const branches = async (period) => {
  if (currentBranch() !== undefined || !await hasBranches()) return { period: period.view, rows: [], reason: currentBranch() !== undefined ? 'one' : 'single' };
  const rows = await compareBranches(async () => {
    const [now, before] = await loadBoth(await fairly(period)); // a branch may be newer than the restaurant
    const { leftOver, expenses } = await costFigures(period, now, before);
    const done = await serviceOf(period.range);
    const rated = await ratingsOf(period.range);
    return {
      ...headOf(now, before), leftOver: leftOver.now, expenses: expenses.now, cancelledShare: shareOf(done.cancelled, done.orders), kitchenMinutes: done.kitchen.median, rating: rated.average, ratings: rated.count,
      line: seriesOf(now.entries, period.chart.buckets).map((p) => p.sales),
    };
  });
  return { period: period.view, unit: period.chart.unit, rows };
};

module.exports = { fairly, overview, sales, bills, menu, dish, costs, service, guests, branches };
