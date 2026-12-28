// What a bill comes to. The tax can depend on how the guest pays, so a bill
// has a total for each way to pay until it is paid. No database here.
const { httpError } = require('./httpError');
const { round } = require('./money');

const WAYS = ['cash', 'EasyPaisa', 'JazzCash', 'Bank'];

const rateFor = (rates, way) => rates[way] ?? rates.cash;
const sameForAll = (rates) => [...WAYS, 'Online'].every((way) => rateFor(rates, way) === rates.cash);
/** The dishes less a reward. A reward lowers the price before tax, as a deal does. */
const dishesOf = (order) => round((order.itemsPrice || 0) - (order.discount || 0));
const beforeTax = (order) => round(dishesOf(order) + (order.shippingPrice || 0));

/** Whole rupees, on the dishes and not on delivery. */
const taxOn = (itemsPrice, percent) => Math.round(itemsPrice * (percent / 100));

/**
 * What is left to pay if it is all paid this way, after payments that came to
 * `paid` with `paidTax` in them. Orders from before rates were kept on them
 * have one fixed total.
 */
const leftToPay = (order, way, { amount: paid = 0, tax: paidTax = 0 } = {}) => {
  if (!order.taxRates) return { amount: round(order.totalPrice - paid), tax: round((order.taxPrice || 0) - paidTax) };
  const all = beforeTax(order);
  const open = round(all - (paid - paidTax));
  const whole = taxOn(dishesOf(order), rateFor(order.taxRates, way));
  // With one rate the tax of the parts adds up to exactly the tax of the bill.
  const tax = !paid || sameForAll(order.taxRates) ? round(whole - paidTax) : round(whole * (open / all));
  return { amount: round(open + tax), tax };
};

/**
 * Divide what is left between `parts` of { method, amount }. Each part covers
 * its share of the dishes and carries the tax of its own method; the last one
 * takes what remains, so nothing is lost to rounding.
 */
const shareParts = (order, parts, paid) => {
  const wayOf = (part) => (part.method === 'cod' ? 'cash' : part.method);
  const fixed = !order.taxRates || sameForAll(order.taxRates);
  const due = leftToPay(order, wayOf(parts[0]), paid);
  let [amountLeft, taxLeft, netLeft] = [due.amount, due.tax, round(due.amount - due.tax)];
  const open = netLeft;
  return parts.map((part, i) => {
    const last = i === parts.length - 1;
    const whole = fixed ? due : leftToPay(order, wayOf(part), paid);
    let amount;
    let tax;
    if (!last) {
      amount = part.amount;
      tax = round(whole.tax * (amount / whole.amount));
    } else if (fixed) {
      [amount, tax] = [amountLeft, taxLeft];
    } else {
      tax = open ? round(whole.tax * (netLeft / open)) : 0;
      amount = round(netLeft + tax);
    }
    const wrong = last ? part.amount !== undefined && part.amount !== amount : false;
    if (wrong || amount <= 0) {
      throw httpError(400, fixed ? `The parts must add up to Rs ${due.amount}` : `The last part must be Rs ${Math.max(0, amount)}`);
    }
    amountLeft = round(amountLeft - amount);
    taxLeft = round(taxLeft - tax);
    netLeft = round(netLeft - (amount - tax));
    return { amount, tax };
  });
};

/** The total for each way to pay. */
const totalsByWay = (order) => Object.fromEntries(WAYS.map((way) => [way, leftToPay(order, way).amount]));

module.exports = { WAYS, dishesOf, taxOn, rateFor, leftToPay, shareParts, totalsByWay };
