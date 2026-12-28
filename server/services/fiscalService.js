// Every paid bill, and money given back for one, reported to the tax office.
// The sale is never held up: the bill is noted in the sale's own transaction
// and sent afterwards.
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const Product = require('../models/Product');
const FiscalInvoice = require('../models/FiscalInvoice');
const { activeFor, contextOf, load, setHealth } = require('./integrations/connections');
const { catalogue } = require('./integrations/providers');
const { ProviderError } = require('./integrations/providerCall');
const { plan, handle, MINUTE } = require('./integrations/jobs');
const { buildInvoice } = require('./fiscalRules');
const { getSettings } = require('./settingsService');
const { httpError } = require('./httpError');

const note = async (fields, title, connection) => {
  const [invoice] = await FiscalInvoice.create([{ ...fields, connection: connection._id, environment: connection.environment }]);
  await plan('fiscal.send', { key: String(invoice._id), title, connection, entityId: invoice._id, branch: invoice.branch });
};

/** The order was just paid. Runs inside that transaction. */
const reportSale = async (order) => {
  // Meal plans are paid from a wallet, and money for a cancelled order goes back.
  if (order.isSubscriptionOrder || order.status === 'CANCELLED' || !(order.totalPrice > 0)) return;
  const connection = await activeFor('fiscal', order.branch);
  if (!connection) return;
  await note({ branch: order.branch, order: order._id, kind: 'sale', ourNumber: order.receiptNumber }, `Bill ${order.receiptNumber} to PRA`, connection);
};

/** Money was given back. Only for bills that were reported. */
const reportRefund = async (order, amount) => {
  const sale = await FiscalInvoice.findOne({ order: order._id, kind: 'sale' });
  if (!sale) return;
  const count = await FiscalInvoice.countDocuments({ order: order._id, kind: 'credit' });
  const ourNumber = `${sale.ourNumber}-C${count + 1}`;
  await note({ branch: order.branch, order: order._id, kind: 'credit', ourNumber, refersTo: sale._id, refund: amount }, `Return ${ourNumber} to PRA`, await load(sale.connection));
};

const setState = (id, state, fields = {}) => FiscalInvoice.updateOne({ _id: id }, { $set: { state, ...fields } });

handle('fiscal.send', {
  // PRA has no way to ask whether a bill arrived, so a person looks it up.
  canCheck: false,
  needsNumber: true,
  run: async (job, { unsure }) => {
    const invoice = await FiscalInvoice.findOne({ _id: job.entityId });
    if (invoice.state === 'sent') return { result: `PRA number ${invoice.number}` };
    if (unsure && invoice.triedAt) throw new ProviderError('unknown', 'It was sent, but no answer came');
    const sale = invoice.kind === 'credit' ? await FiscalInvoice.findOne({ _id: invoice.refersTo }) : null;
    if (sale?.state === 'dropped') { await setState(invoice._id, 'dropped'); return { dropped: true, result: 'The bill itself was set aside' }; }
    if (sale && sale.state !== 'sent') return { again: 10 * MINUTE, result: 'Waits for the bill itself' };

    const order = await Order.findOne({ _id: invoice.order }).lean();
    const payments = await Payment.find({ order: order._id, live: true, status: { $in: ['verified', 'refunded'] } }).sort({ part: 1 }).lean();
    const own = await Product.find({ _id: { $in: order.orderItems.map((i) => i.product) }, pctCode: { $gt: '' } }).select('pctCode').lean();
    const context = contextOf(await load(invoice.connection));
    const { invoice: payload, held } = buildInvoice({
      order, payments, settings: context.settings, codes: new Map(own.map((p) => [String(p._id), p.pctCode])), clock: await getSettings(),
      at: sale ? invoice.createdAt : order.paidAt, credit: sale && { amount: invoice.refund, ourNumber: invoice.ourNumber },
    });
    if (held) { await setState(invoice._id, 'held', { problem: held }); throw Object.assign(new ProviderError('final', held), { held: true }); }

    // Written before it is sent: if we stop here, we know that it may have left.
    await setState(invoice._id, 'waiting', { payload, triedAt: new Date() });
    let answer;
    try {
      answer = await context.provider.fiscal.submit(context, payload);
    } catch (error) {
      if (error.kind === 'temporary') await FiscalInvoice.updateOne({ _id: invoice._id }, { $unset: { triedAt: 1 } });
      if (error.kind !== 'unknown') await setHealth(invoice.connection, 'problem', error.message);
      throw error;
    }
    await FiscalInvoice.updateOne({ _id: invoice._id }, { $set: { state: 'sent', number: answer.number, answerCode: answer.code, sentAt: new Date() }, $unset: { problem: 1 } });
    await setHealth(invoice.connection, 'ok', 'PRA accepted the last bill');
    return { result: `PRA number ${answer.number}` };
  },
  failed: async (job, problem) => FiscalInvoice.updateOne({ _id: job.entityId, state: { $ne: 'held' } }, { $set: { state: 'failed', problem } }),
  unsure: (job, problem) => setState(job.entityId, 'unknown', { problem }),
  retried: (job) => FiscalInvoice.updateOne({ _id: job.entityId }, { $set: { state: 'waiting' }, $unset: { triedAt: 1, problem: 1 } }),
  dropped: (job) => setState(job.entityId, 'dropped'),
  decide: async (job, { arrived, number }, actor) => {
    if (!arrived) {
      await FiscalInvoice.updateOne({ _id: job.entityId }, { $set: { state: 'waiting' }, $unset: { triedAt: 1, problem: 1 } });
      return 'waiting';
    }
    const text = typeof number === 'string' ? number.trim() : '';
    if (!/^[\w-]{5,60}$/.test(text)) throw httpError(400, 'Enter the invoice number that PRA shows');
    await FiscalInvoice.updateOne({ _id: job.entityId }, { $set: { state: 'sent', number: text, sentAt: new Date(), enteredBy: actor._id }, $unset: { problem: 1 } });
    return 'done';
  },
});

/** For the receipt: PRA's number and the address to check it, or that it waits. */
const fiscalOf = async (orderId) => {
  const sale = await FiscalInvoice.findOne({ order: orderId, kind: 'sale' }).lean();
  if (!sale || sale.state === 'dropped') return null;
  const connection = await load(sale.connection);
  return {
    label: 'PRA invoice number', isTest: sale.environment === 'sandbox', number: sale.number || null,
    url: sale.number ? catalogue[connection.provider].fiscal.verifyUrl(sale.number) : null,
  };
};

module.exports = { reportSale, reportRefund, fiscalOf };
