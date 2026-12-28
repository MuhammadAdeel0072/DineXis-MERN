const PDFDocument = require('pdfkit');
const { SPLIT } = require('./paymentRules');
const { WAYS, leftToPay } = require('./billRules');
const { round } = require('./money');

const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString('en-US')}`;
const METHODS = { cash: 'Cash', cod: 'Cash', Bank: 'Bank transfer', Online: 'Paid online', other: 'Other' };
const methodName = (method) => METHODS[method] || method;

const orderKind = (order) => {
  if (order.orderType === 'pickup') return 'Takeaway';
  // Orders from before order types existed say "dine-in" but were deliveries.
  if (order.orderType === 'dine-in' && order.source === 'counter') return order.tableLabel ? `Dine-in, table ${order.tableLabel}` : 'Dine-in';
  return 'Delivery';
};
const title = (order) => (order.status === 'CANCELLED' ? 'Cancelled order' : order.isPaid ? 'Receipt' : 'Bill');

/** What is left to pay, for each way when the tax differs between them. */
const openAmounts = (order) => {
  const paid = { amount: order.paidAmount || 0, tax: order.paidTax || 0 };
  const byWay = WAYS.map((way) => [methodName(way), leftToPay(order, way, paid).amount]);
  return byWay.every(([, amount]) => amount === byWay[0][1]) ? [['To pay', byWay[0][1]]] : byWay.map(([way, amount]) => [`To pay by ${way}`, amount]);
};

const A4 = { size: 'A4', margin: 50, text: 10, heading: 22 };
const ROLL = { width: 227, margin: 12, text: 8, heading: 13 }; // 80 mm
const TALLEST = 14400; // the longest page a PDF may have

const draw = (doc, page, order, payments, settings, fiscal) => {
  const left = page.margin;
  const width = doc.page.width - 2 * page.margin;
  const line = (value, options = {}) => doc.text(String(value), left, doc.y, { width, ...options });
  const centre = (value) => line(value, { align: 'center' });
  const rule = () => {
    doc.moveDown(0.4).moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.5).strokeColor('#999999').stroke();
    doc.moveDown(0.4);
  };
  // Each row is as tall as its longest cell, and moves to a new page if needed.
  const row = (cells, widths = [0.64, 0.36]) => {
    const height = Math.max(...cells.map((cell, i) => doc.heightOfString(String(cell), { width: widths[i] * width - 4 })));
    if (doc.y + height > doc.page.height - page.margin) doc.addPage();
    const top = doc.y;
    let x = left;
    cells.forEach((cell, i) => {
      doc.text(String(cell), x, top, { width: widths[i] * width - 4, align: i ? 'right' : 'left' });
      x += widths[i] * width;
    });
    doc.y = top + height + 3;
  };
  const bold = (work) => { doc.font('Helvetica-Bold'); work(); doc.font('Helvetica'); };

  doc.font('Helvetica').fillColor('#000000').fontSize(page.heading);
  bold(() => centre(settings.businessName || 'DineXis'));
  doc.fontSize(page.text);
  if (settings.businessAddress) centre(settings.businessAddress);
  if (settings.businessPhone) centre(settings.businessPhone);
  if (settings.taxNumber) centre(`${settings.taxName || 'Tax'} number: ${settings.taxNumber}`);
  doc.moveDown(0.6);
  bold(() => centre(title(order)));
  rule();

  const guest = order.shippingAddress?.fullName || [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ');
  if (order.receiptNumber) line(`Receipt number: ${order.receiptNumber}`);
  line(`Order number: ${order.orderNumber}`);
  line(`Date: ${new Date(order.paidAt || order.createdAt).toLocaleString('en-GB', { timeZone: settings.timezone || 'Asia/Karachi', dateStyle: 'short', timeStyle: 'short' })}`);
  line(orderKind(order));
  if (order.guests) line(`Guests: ${order.guests}`);
  if (guest) line(`Name: ${guest}`);
  rule();

  const columns = [0.5, 0.1, 0.2, 0.2];
  bold(() => row(['Dish', 'Qty', 'Price', 'Total'], columns));
  for (const item of order.orderItems) {
    const choices = (item.selectedOptions || []).map((option) => `\n  ${option.optionName}${option.price > 0 && item.optionsPrice !== undefined ? ` +${option.price.toLocaleString('en-US')}` : ''}`).join('');
    row([`${item.name}${item.variantName ? ` (${item.variantName})` : ''}${choices}`, item.qty, rupees(item.price), rupees(round(item.qty * item.price))], columns);
  }
  rule();

  row(['Subtotal', rupees(order.itemsPrice ?? round(order.orderItems.reduce((sum, item) => sum + item.qty * item.price, 0)))]);
  if (order.discount > 0) row([`Reward${order.reward?.name ? `: ${order.reward.name}` : ''}`, `- ${rupees(order.discount)}`]);
  if (order.taxPrice > 0) row([settings.taxName || 'Tax', rupees(order.taxPrice)]);
  if (order.shippingPrice > 0) row(['Delivery', rupees(order.shippingPrice)]);
  doc.fontSize(page.text + 2);
  bold(() => row(['Total', rupees(order.totalPrice)]));
  doc.fontSize(page.text);
  rule();

  for (const p of payments) {
    row([methodName(p.method), rupees(p.amount)]);
    if (p.tendered > p.amount) row(['  Cash given', rupees(p.tendered)]);
    if (p.change > 0) row(['  Change', rupees(p.change)]);
  }
  if (order.isPaid) {
    if (!payments.length) row([order.paymentMethod === SPLIT ? 'Paid' : methodName(order.paymentMethod), rupees(order.totalPrice)]);
    if (order.refundedAmount > 0) row(['Refunded', rupees(order.refundedAmount)]);
  } else if (order.status !== 'CANCELLED') {
    bold(() => line(order.paidAmount > 0 ? 'Partly paid' : 'Not paid yet'));
    for (const [label, amount] of openAmounts(order)) row([label, rupees(amount)]);
  }
  if (fiscal) {
    doc.moveDown(0.8);
    const test = fiscal.isTest ? 'TEST, not a tax invoice. ' : '';
    if (fiscal.number) {
      centre(`${test}${fiscal.label}: ${fiscal.number}`);
      const side = 80;
      if (doc.y + side + 14 > doc.page.height - page.margin) doc.addPage();
      doc.image(fiscal.qr, left + (width - side) / 2, doc.y + 4, { width: side });
      doc.y += side + 8;
      centre('Scan to check this bill with PRA');
    } else centre(`${test}${fiscal.label}: not received yet`);
  }
  if (settings.receiptNote) { doc.moveDown(0.8); centre(settings.receiptNote); }
};

/**
 * The bill or receipt of an order. `payments`: what came in. `settings`: the
 * restaurant's own details; what it has not entered is left out.
 */
const generateReceipt = (order, stream, payments = [], settings = {}, { size, fiscal } = {}) => {
  let page = A4;
  if (size === '80mm') {
    // A till roll is cut after the last line, so measure it first. The extra
    // room keeps the last line from moving to a second page.
    const trial = new PDFDocument({ size: [ROLL.width, TALLEST], margin: ROLL.margin });
    draw(trial, ROLL, order, payments, settings, fiscal);
    page = { ...ROLL, size: [ROLL.width, Math.min(TALLEST, Math.ceil(trial.y + ROLL.margin * 3))] };
  }
  const doc = new PDFDocument({ size: page.size, margin: page.margin });
  doc.pipe(stream);
  draw(doc, page, order, payments, settings, fiscal);
  doc.end();
};

module.exports = { generateReceipt };
