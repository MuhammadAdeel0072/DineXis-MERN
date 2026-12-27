// What a bill comes to for each way to pay. The same sums as the server's
// billRules, which has the last word; this only shows them while typing.
import { toPaisa } from './moneyText';

export const WAYS = ['cash', 'EasyPaisa', 'JazzCash', 'Bank'];

const same = (rates) => WAYS.every((way) => rates[way] === rates.cash);

/** Whether the tax depends on how the guest pays. */
export const differs = (bill) => Boolean(bill?.taxRates) && !same(bill.taxRates);

/** What is left when all of it is paid this way: { amount, tax }. */
export const leftToPay = (bill, way = 'cash') => {
  const [paid, paidTax] = [bill.paidAmount || 0, bill.paidTax || 0];
  if (bill.isPaid) return { amount: 0, tax: 0 };
  if (!bill.taxRates) return { amount: toPaisa(bill.totalPrice - paid), tax: toPaisa((bill.taxPrice || 0) - paidTax) };
  const all = toPaisa((bill.itemsPrice || 0) + (bill.shippingPrice || 0));
  const open = toPaisa(all - (paid - paidTax));
  const whole = Math.round((bill.itemsPrice * (bill.taxRates[way] ?? bill.taxRates.cash)) / 100);
  const tax = !paid || !differs(bill) ? toPaisa(whole - paidTax) : toPaisa(whole * (open / all));
  return { amount: toPaisa(open + tax), tax };
};

/** What part `index` has to be, when the others stay as they are. */
export const restFor = (bill, parts, index) => {
  const others = parts.filter((_, i) => i !== index);
  if (!differs(bill)) return toPaisa(leftToPay(bill).amount - others.reduce((sum, part) => sum + Number(part.amount || 0), 0));
  const cash = leftToPay(bill, 'cash');
  const open = toPaisa(cash.amount - cash.tax);
  let net = open;
  for (const part of others) {
    const whole = leftToPay(bill, part.method);
    const amount = Number(part.amount || 0);
    net = toPaisa(net - (amount - toPaisa(whole.tax * (amount / whole.amount))));
  }
  return toPaisa(net + toPaisa(leftToPay(bill, parts[index].method).tax * (net / open)));
};
