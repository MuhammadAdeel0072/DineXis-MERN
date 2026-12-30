// The invoice PRA receives for a bill, field by field as in its specification
// v1.2, tables 1 and 2. No database here. What PRA's document leaves open is
// decided by the owner in the connection's settings; until then `held` says
// what is missing and nothing is sent.
const { round } = require('./money');
const { dishesOf, rateFor } = require('./billRules');
const { localClock } = require('./businessDay');

const MODES = { cash: 1, Online: 2 }; // PRA: 1 Cash, 2 Card, 5 Mixed
const MIXED = 5;
const NEW = 1;
const CREDIT = 3;

const code8 = (code) => String(code || '').replace(/\D/g, '');
const wallClock = (date, settings) => {
  const { day, minute } = localClock(date, settings);
  const two = (n) => String(n).padStart(2, '0');
  return `${day} ${two(Math.floor(minute / 60))}:${two(minute % 60)}:${two(date.getUTCSeconds())}`;
};

/** Divide `whole` by `weights`; the last part takes what rounding left. */
const divide = (whole, weights) => {
  const all = weights.reduce((sum, w) => sum + w, 0);
  let left = whole;
  return weights.map((weight, i) => {
    const part = i === weights.length - 1 ? round(left) : all ? round(whole * (weight / all)) : 0;
    left = round(left - part);
    return part;
  });
};

/**
 * `order` with its `payments` received. `codes`: product id -> its own PCT
 * code. `credit`: { amount, ourNumber } for money given back.
 */
const buildInvoice = ({ order, payments, settings, codes = new Map(), clock, at, credit }) => {
  const held = (why) => ({ held: why });
  const modes = new Set();
  for (const { method } of payments) {
    const mode = MODES[method] || (['EasyPaisa', 'JazzCash', 'Bank'].includes(method) ? Number(settings.wallets) || 0 : 0);
    if (!mode) return held('Choose how wallet and bank payments are reported to PRA');
    modes.add(mode);
  }
  if (!modes.size) return held('No payment was found for this bill');

  const paid = round(payments.reduce((sum, p) => sum + p.amount, 0));
  const tax = round(payments.reduce((sum, p) => sum + (p.tax || 0), 0));
  const dishes = dishesOf(order);
  const rates = new Set(payments.map((p) => rateFor(order.taxRates || {}, p.method)));
  let rate = [...rates][0];
  if (rates.size > 1) {
    if (settings.mixedRates !== 'average') return held('Decide how bills with two tax rates are reported to PRA');
    rate = undefined;
  }
  // Bills from before rates were kept, and mixed ones: the rate that was charged.
  rate ??= dishes ? round((tax / dishes) * 100) : 0;

  const delivery = order.shippingPrice || 0;
  if (delivery > 0 && !['leave_out', 'item'].includes(settings.delivery)) return held('Decide how the delivery fee is reported to PRA');

  let share = 1;
  if (credit) {
    share = credit.amount / paid;
    if (share < 1 && settings.partRefunds !== 'credit') return held('Decide what happens when a part of a bill is refunded');
  }
  const type = credit ? CREDIT : NEW;
  const refersTo = credit ? order.receiptNumber : null;
  const part = (amount) => (share === 1 ? round(amount) : round(amount * share));

  const list = order.orderItems.map((item) => round(item.price * item.qty));
  const discounts = divide(part(order.discount || 0), list);
  const sales = divide(part(dishes), list);
  const taxes = divide(part(tax), list);
  const items = [];
  for (const [i, item] of order.orderItems.entries()) {
    const PCTCode = code8(codes.get(String(item.product)) || settings.pctCode);
    if (PCTCode.length !== 8) return held(`"${item.name}" has no PCT code`);
    items.push({
      ItemCode: String(item.product), ItemName: `${item.name}${item.variantName ? ` (${item.variantName})` : ''}`.slice(0, 150), Quantity: item.qty, PCTCode, TaxRate: rate,
      SaleValue: sales[i], TotalAmount: round(sales[i] + taxes[i]), TaxCharged: taxes[i], Discount: discounts[i], FurtherTax: 0, InvoiceType: type, RefUSIN: refersTo,
    });
  }
  if (delivery > 0 && settings.delivery === 'item') {
    items.push({
      ItemCode: 'DELIVERY', ItemName: 'Delivery', Quantity: 1, PCTCode: code8(settings.pctCode), TaxRate: 0, SaleValue: part(delivery), TotalAmount: part(delivery), TaxCharged: 0, Discount: 0, FurtherTax: 0, InvoiceType: type, RefUSIN: refersTo,
    });
  }
  const sum = (key) => round(items.reduce((total, item) => total + item[key], 0));
  return {
    invoice: {
      InvoiceNumber: '', POSID: Number(settings.posId), USIN: credit ? credit.ourNumber : order.receiptNumber, DateTime: wallClock(at, clock),
      TotalBillAmount: sum('TotalAmount'), TotalQuantity: sum('Quantity'), TotalSaleValue: sum('SaleValue'), TotalTaxCharged: sum('TaxCharged'), Discount: sum('Discount'), FurtherTax: 0,
      PaymentMode: modes.size > 1 ? MIXED : [...modes][0], RefUSIN: refersTo, InvoiceType: type, Items: items,
    },
  };
};

module.exports = { buildInvoice, divide };
