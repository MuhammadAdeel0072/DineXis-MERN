const PDFDocument = require('pdfkit');

const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString('en-US')}`;

const paymentLine = (order) => {
  if (!order.isPaid) return 'Not paid yet';
  if (order.refundedAmount > 0) return `Paid, ${rupees(order.refundedAmount)} refunded`;
  return 'Paid';
};

const generateReceipt = (order, stream) => {
  const doc = new PDFDocument({ margin: 50 });
  doc.pipe(stream);

  doc.fillColor('#D4AF37').fontSize(25).text('DineXis', { align: 'center' });
  doc.fillColor('#444444').fontSize(12).moveDown();
  const customer = order.shippingAddress?.fullName
    || [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ') || 'Guest';
  if (order.receiptNumber) doc.text(`Receipt Number: ${order.receiptNumber}`);
  doc.text(`Order Number: ${order.orderNumber}`);
  doc.text(`Date: ${new Date(order.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })}`);
  doc.text(`Customer: ${customer}`).moveDown();

  // Each row is as tall as its longest cell, and moves to a new page if needed.
  const row = (cells) => {
    const widths = [210, 60, 110, 110];
    const height = Math.max(...cells.map((cell, i) => doc.heightOfString(String(cell), { width: widths[i] - 8 })));
    if (doc.y + height > doc.page.height - 60) doc.addPage();
    const top = doc.y;
    let left = 50;
    cells.forEach((cell, i) => {
      doc.text(String(cell), left, top, { width: widths[i] - 8, align: i ? 'right' : 'left' });
      left += widths[i];
    });
    doc.x = 50;
    doc.y = top + height + 4;
  };

  doc.fontSize(10);
  row(['Item', 'Quantity', 'Price', 'Total']);
  for (const item of order.orderItems) {
    row([item.variantName ? `${item.name} (${item.variantName})` : item.name, item.qty, rupees(item.price), rupees(item.qty * item.price)]);
  }
  doc.moveDown();
  if (order.taxPrice > 0) row(['Tax', '', '', rupees(order.taxPrice)]);
  if (order.shippingPrice > 0) row(['Delivery', '', '', rupees(order.shippingPrice)]);
  doc.fontSize(12);
  row(['Total', '', '', rupees(order.totalPrice)]);
  row(['Payment', '', '', paymentLine(order)]);
  doc.moveDown().fillColor('#D4AF37').text('Thank you for choosing DineXis!', 50, doc.y, { align: 'center' });

  doc.end();
};

module.exports = { generateReceipt };
