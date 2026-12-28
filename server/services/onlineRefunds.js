// Asking the payment provider to give money back. Runs inside the transaction
// of the refund; the answer is handled in onlinePaymentService.
const OnlineRefund = require('../models/OnlineRefund');
const { catalogue } = require('./integrations/providers');
const { plan } = require('./integrations/jobs');

const requestRefund = async (online, { order, payment, actor, amount, reason, requestKey }) => {
  const [ask] = await OnlineRefund.create([{ online: online._id, order, payment, amount, reason, requestKey, by: actor?._id }]);
  const from = catalogue[online.provider].payment.refundFrom?.(online.paidAt || new Date()) || new Date();
  await plan('payment.refund', {
    key: String(ask._id), title: `Refund of Rs ${amount} for ${online.reference}`, connection: { _id: online.connection, provider: online.provider, environment: online.environment },
    entityId: ask._id, branch: online.branch, delay: Math.max(0, from - Date.now()),
  });
  return ask;
};

module.exports = { requestRefund };
