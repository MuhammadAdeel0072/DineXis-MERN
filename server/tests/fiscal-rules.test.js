// The invoice PRA receives, field by field. No database.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { buildInvoice, divide } = require('../services/fiscalRules');

const clock = { timezone: 'Asia/Karachi', businessDayStartHour: 0 };
const settings = { posId: '900001', pctCode: '9801.0000' };
const at = new Date('2026-05-01T07:05:09Z');
const order = (fields = {}) => ({
  receiptNumber: 'R-000007', itemsPrice: 1000, shippingPrice: 0, taxRates: { cash: 16, Online: 8, EasyPaisa: 16 }, taxPrice: 160,
  orderItems: [{ product: 'a', name: 'Karahi', qty: 2, price: 300 }, { product: 'b', name: 'Naan', qty: 4, price: 100 }], ...fields,
});
const cash = [{ method: 'cash', amount: 1160, tax: 160 }];
const build = (o = {}, fields = {}) => buildInvoice({ order: order(o), payments: cash, settings, clock, at, ...fields });
const sum = (list, key) => Math.round(list.reduce((s, x) => s + x[key], 0) * 100) / 100;

describe('The invoice for PRA', () => {
  test('a cash bill', () => {
    const { invoice } = build();
    assert.deepEqual((({ Items, ...rest }) => rest)(invoice), {
      InvoiceNumber: '', POSID: 900001, USIN: 'R-000007', DateTime: '2026-05-01 12:05:09', TotalBillAmount: 1160, TotalQuantity: 6, TotalSaleValue: 1000,
      TotalTaxCharged: 160, Discount: 0, FurtherTax: 0, PaymentMode: 1, RefUSIN: null, InvoiceType: 1,
    });
    assert.deepEqual(invoice.Items[0], { ItemCode: 'a', ItemName: 'Karahi', Quantity: 2, PCTCode: '98010000', TaxRate: 16, SaleValue: 600, TotalAmount: 696, TaxCharged: 96, Discount: 0, FurtherTax: 0, InvoiceType: 1, RefUSIN: null });
  });

  test('items always add up to the totals, to the paisa', () => {
    assert.deepEqual(divide(100, [1, 1, 1]), [33.33, 33.33, 33.34]);
    for (const discount of [0, 33.33, 100, 999]) {
      const dishes = 1000 - discount;
      const tax = Math.round(dishes * 16) / 100;
      const { invoice } = build({ discount }, { payments: [{ method: 'cash', amount: Math.round((dishes + tax) * 100) / 100, tax }] });
      for (const [total, item] of [['TotalSaleValue', 'SaleValue'], ['TotalTaxCharged', 'TaxCharged'], ['TotalBillAmount', 'TotalAmount'], ['Discount', 'Discount']]) assert.equal(invoice[total], sum(invoice.Items, item));
      assert.deepEqual([invoice.TotalSaleValue, invoice.TotalTaxCharged], [Math.round(dishes * 100) / 100, tax]);
    }
  });

  test('what PRA leaves open is held until the owner decides', () => {
    const wallet = [{ method: 'EasyPaisa', amount: 1160, tax: 160 }];
    assert.match(build({}, { payments: wallet }).held, /wallet/);
    assert.equal(build({}, { payments: wallet, settings: { ...settings, wallets: '2' } }).invoice.PaymentMode, 2);
    assert.match(build({ shippingPrice: 100 }).held, /delivery/);
    assert.equal(build({ shippingPrice: 100 }, { settings: { ...settings, delivery: 'leave_out' } }).invoice.TotalBillAmount, 1160);
    const withFee = build({ shippingPrice: 100 }, { payments: [{ ...cash[0], amount: 1260 }], settings: { ...settings, delivery: 'item' } }).invoice;
    assert.deepEqual([withFee.TotalBillAmount, withFee.TotalTaxCharged, withFee.Items.length], [1260, 160, 3]);
    const two = [{ method: 'cash', amount: 580, tax: 80 }, { method: 'Online', amount: 540, tax: 40 }];
    assert.match(build({}, { payments: two }).held, /two tax rates/);
    const mixed = build({}, { payments: two, settings: { ...settings, mixedRates: 'average' } }).invoice;
    assert.deepEqual([mixed.PaymentMode, mixed.TotalTaxCharged, mixed.Items[0].TaxRate], [5, 120, 12]);
    assert.match(build({}, { settings: { posId: '1' } }).held, /PCT code/);
  });

  test('a dish can have its own code', () => {
    const { invoice } = build({}, { codes: new Map([['b', '1905.9000']]) });
    assert.deepEqual(invoice.Items.map((i) => i.PCTCode), ['98010000', '19059000']);
  });

  test('money given back: a credit that points to the bill', () => {
    const whole = build({}, { credit: { amount: 1160, ourNumber: 'R-000007-C1' } }).invoice;
    assert.deepEqual([whole.InvoiceType, whole.USIN, whole.RefUSIN, whole.Items[0].RefUSIN, whole.TotalBillAmount], [3, 'R-000007-C1', 'R-000007', 'R-000007', 1160]);
    const part = { credit: { amount: 290, ourNumber: 'R-000007-C1' } };
    assert.match(build({}, part).held, /part of a bill/);
    assert.deepEqual(['TotalBillAmount', 'TotalTaxCharged'].map((k) => build({}, { ...part, settings: { ...settings, partRefunds: 'credit' } }).invoice[k]), [290, 40]);
  });
});
