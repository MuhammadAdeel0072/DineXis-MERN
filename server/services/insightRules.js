// What is worth telling the restaurant, from figures already worked out. No
// database, so each rule is easy to test. A rule speaks only when there is
// enough to go on, and always says what it is based on. Nothing is predicted.
//
//   critical  money is being lost now
//   warning   got worse, or needs somebody
//   note      worth knowing; nothing is wrong
//   good      went well
const { round } = require('./money');

const ENOUGH_BILLS = 20;
const LEVELS = ['critical', 'warning', 'good', 'note'];
const CHANNELS = { 'dine-in': 'dine-in', takeaway: 'takeaway', delivery: 'delivery', online: 'online pickup' };

const rupees = (n) => `Rs. ${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const percent = (part) => `${Math.round(Math.abs(part) * 100)}%`;
const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const change = (now, before) => (before > 0 ? (now - before) / before : null);
const nameOf = (dish) => (dish.variantName ? `${dish.name} (${dish.variantName})` : dish.name);

/** Did sales move because of the number of bills, or what each one was worth? */
const driverOf = ({ sales, bills }) => {
  if (!bills.now || !bills.before) return null;
  const averageBefore = sales.before / bills.before;
  const byBills = (bills.now - bills.before) * averageBefore;
  const byAverage = (sales.now / bills.now - averageBefore) * bills.now;
  const total = sales.now - sales.before;
  const main = Math.abs(byBills) >= Math.abs(byAverage) ? 'bills' : 'average';
  // It must push the same way as the total, or it explains nothing.
  return Math.sign(main === 'bills' ? byBills : byAverage) === Math.sign(total) ? main : null;
};

/** The channel that moved most in the direction of the total. */
const channelBehind = (channels, total) => channels
  .map((c) => ({ ...c, moved: c.sales.now - c.sales.before })).filter((c) => Math.sign(c.moved) === Math.sign(total) && Math.abs(c.moved) >= Math.abs(total) * 0.4)
  .sort((a, b) => Math.abs(b.moved) - Math.abs(a.moved))[0] || null;

/** One sentence for the top of the page. */
const headline = ({ sales, bills, channels, days }) => {
  const same = days === 1 ? 'the same weekday' : 'the same weekdays';
  if (!bills.now) return 'No bills were paid in this period.';
  if (!bills.before) return `You sold ${rupees(sales.now)} on ${count(bills.now, 'bill')}.`;
  const moved = change(sales.now, sales.before);
  if (moved === null) return `You sold ${rupees(sales.now)} on ${count(bills.now, 'bill')}.`;
  if (Math.abs(moved) < 0.03) return `Sales held steady against ${same} before.`;
  const up = moved > 0;
  const driver = driverOf({ sales, bills });
  const channel = channels.length > 1 && channelBehind(channels, sales.now - sales.before);
  const why = [
    driver === 'bills' && `${up ? 'more' : 'fewer'} ${channel && Math.sign(channel.bills.now - channel.bills.before) === Math.sign(moved) ? `${CHANNELS[channel.key]} ` : ''}bills`,
    driver === 'average' && `${up ? 'larger' : 'smaller'} bills`,
  ].find(Boolean);
  return `Sales are ${percent(moved)} ${up ? 'higher' : 'lower'} than on ${same} before${why ? `, mostly from ${why}` : ''}.`;
};

const trade = ({ sales, bills, channels, weekdays }) => {
  const found = [];
  const moved = change(sales.now, sales.before);
  if (moved !== null && Math.min(bills.now, bills.before) >= ENOUGH_BILLS && Math.abs(moved) >= 0.1) {
    const channel = channels.length > 1 && channelBehind(channels, sales.now - sales.before);
    const what = channel ? `${CHANNELS[channel.key][0].toUpperCase()}${CHANNELS[channel.key].slice(1)} went from ${rupees(channel.sales.before)} to ${rupees(channel.sales.now)}.` : `Paid bills went from ${bills.before} to ${bills.now}.`;
    found.push(moved < 0 ? {
      id: 'sales-down', level: moved <= -0.25 ? 'critical' : 'warning', title: `Sales fell ${percent(moved)}`, detail: what,
      impact: `${rupees(sales.now - sales.before)} less than before`, size: sales.before - sales.now,
      advice: 'Look at which days and hours dropped, then check whether anything changed on them: opening hours, staff, sold-out dishes.', link: '/insights/sales', action: 'See when it dropped',
    } : {
      id: 'sales-up', level: 'good', title: `Sales grew ${percent(moved)}`, detail: what,
      impact: `${rupees(sales.now - sales.before)} more than before`, size: sales.now - sales.before,
      advice: 'Check that stock and staff on the busiest days keep up.', link: '/insights/sales', action: 'See when it grew',
    });
    found.at(-1).basis = `${count(bills.now, 'paid bill')}, compared with ${bills.before.toLocaleString('en-US')} before`;
  }
  // Each weekday must have been seen at least three times.
  if (weekdays?.length === 7 && weekdays.every((d) => d.days >= 3)) {
    const mean = weekdays.reduce((sum, d) => sum + d.average, 0) / 7;
    const quiet = [...weekdays].sort((a, b) => a.average - b.average)[0];
    if (quiet.average > 0 && quiet.average < mean * 0.7) found.push({
      id: 'quiet-day', level: 'note', title: `${quiet.name}s are your quietest day`, detail: `A usual ${quiet.name} sells ${rupees(quiet.average)}. An average day sells ${rupees(mean)}.`,
      impact: `${rupees(mean - quiet.average)} below an average day`, size: mean - quiet.average,
      advice: `Try an offer that runs on ${quiet.name}s only, or plan a smaller shift.`, link: '/insights/sales', action: 'See the busy hours', basis: `${count(quiet.days, quiet.name)} in this period`,
    });
  }
  return found;
};

const dishes = ({ rows, uncostedShare }) => {
  const found = [];
  const known = rows.filter((d) => d.margin !== null && d.qty > 0);
  const losing = known.filter((d) => d.margin < 0).sort((a, b) => a.margin - b.margin);
  if (losing.length) {
    const [worst] = losing;
    const lost = losing.reduce((sum, d) => sum - d.margin, 0);
    found.push({
      id: 'below-cost', level: 'critical', title: losing.length === 1 ? `${nameOf(worst)} sells below its cost` : `${losing.length} dishes sell below their cost`,
      detail: `${nameOf(worst)} brings in ${rupees(worst.portionCost + worst.portionMargin)} a portion after deals and refunds, but its ingredients cost ${rupees(worst.portionCost)}.`,
      impact: `${rupees(lost)} lost on ${count(Math.round(losing.reduce((sum, d) => sum + d.qty, 0)), 'portion')}`, size: lost,
      advice: worst.menuPrice > worst.portionCost ? `Its menu price of ${rupees(worst.menuPrice)} covers the cost, so look at the deals and refunds on it.` : `Raise the price above ${rupees(worst.portionCost)}, make the portion smaller, or find a cheaper supplier.`, link: `/insights/menu?show=losing${losing.length === 1 ? `&${new URLSearchParams({ dish: String(worst.product), ...(worst.variantName && { size: worst.variantName }) })}` : ''}`, action: losing.length === 1 ? 'See the dish' : 'See the dishes',
      basis: 'Your own cost, or the recipe at the prices you paid',
    });
  }
  const thin = known.filter((d) => d.group === 'thin' && d.margin >= 0).sort((a, b) => b.qty - a.qty)[0];
  if (thin) found.push({
    id: 'thin-margin', level: 'note', title: `${nameOf(thin)} is popular but earns little`, detail: `It leaves ${rupees(thin.portionMargin)} a portion. Your average dish leaves ${rupees(thin.averageMargin)}.`,
    impact: `Rs. 10 more a portion would have added ${rupees(thin.qty * 10)}`, size: thin.qty * 10,
    advice: 'Try a small price rise, or look for the costliest ingredient in its recipe.', link: '/insights/menu?show=thin', action: 'Compare dishes', basis: `${count(Math.round(thin.qty), 'portion')} sold`,
  });
  const hidden = known.filter((d) => d.group === 'hidden').sort((a, b) => b.portionMargin - a.portionMargin)[0];
  if (hidden) found.push({
    id: 'hidden-earner', level: 'note', title: `${nameOf(hidden)} earns well but few order it`, detail: `It leaves ${rupees(hidden.portionMargin)} a portion. Your average dish leaves ${rupees(hidden.averageMargin)}.`,
    impact: `Only ${count(Math.round(hidden.qty), 'portion')} sold`, size: hidden.portionMargin,
    advice: 'Move it higher on the menu, or have waiters suggest it.', link: '/insights/menu?show=hidden', action: 'Compare dishes', basis: `${count(Math.round(hidden.qty), 'portion')} sold in this period`,
  });
  if (uncostedShare > 0.2) found.push({
    id: 'no-cost', level: 'note', title: `${percent(uncostedShare)} of dish sales have no known cost`, detail: 'Dishes without a recipe or a cost are left out of every margin.',
    impact: 'Margins show only part of your menu', size: 0, advice: 'Add recipes for your best sellers first.', link: '/stock?tab=recipes', action: 'Add recipes', basis: 'Dishes sold in this period',
  });
  return found;
};

const costs = ({ sales, expenses, leftOver, missing, length }) => {
  const found = [];
  // Rent for a month in one week says nothing, so only four weeks or more.
  if (length >= 28 && sales.now > 0 && leftOver.now < 0) found.push({
    id: 'spent-more', level: 'critical', title: 'You spent more than you sold', detail: `Sales were ${rupees(sales.now)}. Recorded expenses were ${rupees(expenses.now)}.`,
    impact: `${rupees(leftOver.now)} short`, size: -leftOver.now, advice: 'See which kind of expense grew, and whether a bill for several months was paid at once.', link: '/insights/costs', action: 'See the expenses', basis: 'Recorded sales and expenses',
  });
  if (length >= 28 && sales.now > 0 && missing.length) found.push({
    id: 'missing-costs', level: 'note', title: `No ${missing.map((m) => m.toLowerCase()).join(' or ')} recorded`, detail: 'What is left after expenses looks better than it is until these are entered.',
    impact: 'Your result is not complete', size: 0, advice: 'Enter them under Expenses.', link: '/expenses', action: 'Record an expense', basis: 'Expenses in this period',
  });
  return found;
};

const stock = ({ waste, wasteBefore, topCause, topWaste, gap, sales, prices, low }) => {
  const found = [];
  const share = sales.now > 0 ? waste / sales.now : 0;
  const grew = change(waste, wasteBefore);
  if (waste > 0 && (share >= 0.01 || (grew !== null && grew >= 0.25 && share >= 0.003))) found.push({
    id: 'waste', level: share >= 0.04 ? 'critical' : 'warning', title: `${rupees(waste)} of food was thrown away`,
    detail: `${topCause ? `Most often: ${topCause.toLowerCase()}. ` : ''}${topWaste ? `${topWaste.name} cost the most, ${rupees(topWaste.value)}.` : ''}`.trim(),
    impact: sales.now > 0 ? `${(share * 100).toFixed(1)}% of sales${grew !== null && Math.abs(grew) >= 0.1 ? `, ${percent(grew)} ${grew > 0 ? 'more' : 'less'} than before` : ''}` : rupees(waste), size: waste,
    advice: topWaste ? `Buy or prepare less ${topWaste.name.toLowerCase()} at a time.` : 'Prepare smaller batches.', link: '/stock?tab=waste', action: 'See the waste', basis: 'Waste your staff recorded',
  });
  if (gap < 0 && sales.now > 0 && -gap >= sales.now * 0.005) found.push({
    id: 'stock-gap', level: -gap >= sales.now * 0.03 ? 'critical' : 'warning', title: `${rupees(gap)} of stock is missing`, detail: 'Counting found less than deliveries, recipes and recorded waste explain.',
    impact: `${((-gap / sales.now) * 100).toFixed(1)}% of sales`, size: -gap, advice: 'Check portion sizes first, then waste nobody wrote down.', link: '/stock?tab=waste', action: 'See the gaps', basis: 'Stock counts in this period',
  });
  const dear = prices.filter((p) => p.rise >= 0.1).sort((a, b) => b.extra - a.extra);
  if (dear.length) found.push({
    id: 'price-rise', level: 'warning', title: `${dear[0].name} costs ${percent(dear[0].rise)} more`,
    detail: `You last paid ${rupees(dear[0].now * dear[0].per)} a ${dear[0].unitName}, up from ${rupees(dear[0].before * dear[0].per)}.${dear.length > 1 ? ` ${count(dear.length - 1, 'other ingredient')} went up too.` : ''}`,
    impact: dear[0].extra > 0 ? `${rupees(dear[0].extra)} more for what you bought` : 'Your next dishes cost more', size: dear[0].extra,
    advice: 'Ask another supplier for a price, or check the dishes that use it.', link: '/stock?tab=buying', action: 'See deliveries', basis: 'Prices on your delivery bills',
  });
  if (low.length) found.push({
    id: 'low-stock', level: 'warning', title: `${count(low.length, 'ingredient is', 'ingredients are')} running low`, detail: `${low.slice(0, 3).join(', ')}${low.length > 3 ? ` and ${low.length - 3} more` : ''}.`,
    impact: 'Dishes that need them may sell out', size: 0, advice: 'Order today.', link: '/stock?tab=buying', action: 'Order stock', basis: 'Stock right now, whatever the period',
  });
  return found;
};

const service = ({ orders, cancelled, topReason, cancelledValue, kitchen, deliveries, failed, topFailure }) => {
  const found = [];
  if (orders >= ENOUGH_BILLS && cancelled >= 3 && cancelled / orders >= 0.05) found.push({
    id: 'cancelled', level: cancelled / orders >= 0.15 ? 'critical' : 'warning', title: `${percent(cancelled / orders)} of orders were cancelled`, detail: topReason ? `The most common reason: “${topReason.reason}”, ${count(topReason.count, 'time')}.` : '',
    impact: `${rupees(cancelledValue)} of orders lost`, size: cancelledValue, advice: 'Fix the most common reason first.', link: '/insights/service', action: 'See the reasons', basis: `${cancelled} of ${orders} orders`,
  });
  const slower = change(kitchen.now, kitchen.before);
  if (Math.min(kitchen.count, kitchen.countBefore) >= ENOUGH_BILLS && slower !== null && slower >= 0.2 && kitchen.now - kitchen.before >= 3) found.push({
    id: 'slow-kitchen', level: 'warning', title: `The kitchen is ${Math.round(kitchen.now - kitchen.before)} minutes slower`, detail: `Half of all orders now take longer than ${Math.round(kitchen.now)} minutes to cook. It was ${Math.round(kitchen.before)}.`,
    impact: `${percent(slower)} longer for each guest`, size: 0, advice: 'See at which hours it is slowest, and add a cook or prepare ahead then.', link: '/insights/service', action: 'See the slow hours', basis: `${count(kitchen.count, 'order')} timed by the kitchen screen`,
  });
  if (failed >= 3 && deliveries + failed > 0 && failed / (deliveries + failed) >= 0.05) found.push({
    id: 'failed-delivery', level: 'warning', title: `${count(failed, 'delivery attempt')} failed`, detail: topFailure ? `Most often: ${topFailure.reason.toLowerCase()}.` : '',
    impact: `${percent(failed / (deliveries + failed))} of all attempts`, size: 0, advice: 'Call the guest before the rider leaves.', link: '/insights/service', action: 'See why', basis: `${deliveries + failed} delivery attempts`,
  });
  return found;
};

const guests = ({ rating, ratingBefore, ratings, ratingsBefore, unanswered, lapsed }) => {
  const found = [];
  if (Math.min(ratings, ratingsBefore) >= 10 && ratingBefore - rating >= 0.3) found.push({
    id: 'rating-down', level: 'warning', title: `Your rating fell to ${rating.toFixed(1)}`, detail: `It was ${ratingBefore.toFixed(1)} before.`, impact: `From ${count(ratings, 'guest')}`, size: 0,
    advice: 'Read what guests with 1 to 3 stars wrote.', link: '/insights/guests', action: 'Read the comments', basis: `${ratings} ratings, compared with ${ratingsBefore}`,
  });
  if (unanswered > 0) found.push({
    id: 'unanswered', level: 'warning', title: `${count(unanswered, 'unhappy guest')} without an answer`, detail: 'They gave 1 or 2 stars and nobody replied yet.', impact: 'They may not come back', size: 0,
    advice: 'Answer them today. They get a notification.', link: '/feedback', action: 'Answer now', basis: 'Feedback in this period',
  });
  if (lapsed.count >= 3) found.push({
    id: 'lapsed', level: 'note', title: `${lapsed.count} regular guests did not order`, detail: 'They ordered at least three times in the 12 weeks before.', impact: `They spent ${rupees(lapsed.spent)} in those weeks`, size: lapsed.spent,
    advice: 'Send them a message or an offer.', link: '/insights/guests', action: 'See who', basis: 'Guests with an account',
  });
  return found;
};

const cash = ({ short, drawers }) => (short < 0 ? [{
  id: 'cash-short', level: 'warning', title: `${rupees(short)} is missing from cash drawers`, detail: `${count(drawers, 'drawer was', 'drawers were')} counted short.`, impact: `${rupees(short)} short in total`, size: -short,
  advice: 'Check the reasons the cashiers gave.', link: '/shifts', action: 'See the drawers', basis: 'Counted cash drawers',
}] : []);

const RULES = { trade, dishes, costs, stock, service, guests, cash };

/** Runs the rules whose figures are there; what a person may not see is left out. */
const findInsights = (figures) => Object.entries(RULES)
  .flatMap(([key, rule]) => (figures[key] ? rule(figures[key]) : []))
  .map((insight) => ({ ...insight, size: round(insight.size) }))
  .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || b.size - a.size);

const ENOUGH_DISHES = 4;
const ENOUGH_PORTIONS = 30;
/**
 * Sorts dishes by how often they sell and what a portion leaves. "Popular" is
 * at least 70% of an even share of all portions, the usual measure.
 */
const groupDishes = (rows) => {
  const known = rows.filter((d) => d.margin !== null && d.qty > 0);
  const portions = known.reduce((sum, d) => sum + d.qty, 0);
  if (known.length < ENOUGH_DISHES || portions < ENOUGH_PORTIONS) return { rows: rows.map((d) => ({ ...d, group: null })), limits: null };
  const averageMargin = round(known.reduce((sum, d) => sum + d.margin, 0) / portions);
  const popular = round((portions / known.length) * 0.7);
  const groupOf = (d) => {
    if (d.margin === null || d.qty <= 0) return null;
    if (d.qty >= popular) return d.portionMargin >= averageMargin ? 'star' : 'thin';
    return d.portionMargin >= averageMargin ? 'hidden' : 'weak';
  };
  return { rows: rows.map((d) => ({ ...d, group: groupOf(d), averageMargin })), limits: { averageMargin, popular } };
};

module.exports = { findInsights, headline, driverOf, groupDishes, change, LEVELS };
