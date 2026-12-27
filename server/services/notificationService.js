// What customers are told about their orders, in the app and by email.
// `note*` functions run inside the transaction of the change; `sendNotices`
// runs after it, so a slow mail server never holds up or undoes an order.
const Notification = require('../models/Notification');
const User = require('../models/User');
const { emitEvent } = require('./socketService');
const { sendNoticeEmail } = require('./emailService');
const { isDelivery } = require('./orderRules');

const MAX_TRIES = 3;
const RETRY_AFTER = 5 * 60 * 1000;
// "Your order is on its way" helps nobody hours later.
const TOO_LATE = 2 * 60 * 60 * 1000;

const rupees = (amount) => `Rs. ${amount}`;
const toPay = (order) => (order.isPaid || order.paymentMethod !== 'cod' ? '' : ` Please have ${rupees(order.totalPrice)} ready.`);

// For each status: what to say, and whether it is also worth an email.
const NEWS = {
  PENDING: (o) => ({ kind: 'placed', email: true, title: `We have your order ${o.orderNumber}`, body: `${rupees(o.totalPrice)}, ${isDelivery(o) ? 'to be delivered' : 'to be collected'}. We will tell you when the kitchen starts.` }),
  PREPARING: (o) => ({ kind: 'cooking', title: 'Your food is being cooked', body: `Order ${o.orderNumber}` }),
  READY_FOR_DELIVERY: (o) => (isDelivery(o) ? null : { kind: 'ready', email: true, title: `Order ${o.orderNumber} is ready to collect`, body: `Show this number at the counter.${toPay(o)}` }),
  PICKED_UP: (o) => ({ kind: 'on_the_way', email: true, title: `Order ${o.orderNumber} is on its way`, body: `${o.riderName ? `${o.riderName} is bringing it.` : 'The rider has left the restaurant.'}${toPay(o)}` }),
  ARRIVED: (o) => ({ kind: 'arrived', title: 'Your rider has arrived', body: `Order ${o.orderNumber}.${toPay(o)}` }),
  DELIVERED: (o) => ({ kind: 'delivered', email: true, title: `Order ${o.orderNumber} was ${isDelivery(o) ? 'delivered' : 'collected'}`, body: 'Enjoy your meal. You can tell us how it was on the order\'s page.' }),
  DELIVERY_FAILED: (o) => ({ kind: 'failed', email: true, title: `We could not deliver order ${o.orderNumber}`, body: 'Please call the restaurant to agree what happens next.' }),
  CANCELLED: (o) => ({ kind: 'cancelled', email: true, title: `Order ${o.orderNumber} was cancelled`, body: `Reason: ${o.cancelReason || 'none given'}.${o.isPaid || o.paidAmount > 0 ? ' The restaurant will arrange your refund.' : ''}` }),
};
NEWS.OUT_FOR_DELIVERY = NEWS.PICKED_UP;

const tell = async (order, news) => {
  // Bills opened at the counter or a table have no customer to tell.
  if (!news || !order.user || order.source === 'counter') return;
  const user = await User.findById(order.user._id || order.user);
  if (!user) return;
  const { kind, title, body, email } = news;
  await Notification.create([{
    user: user._id, order: order._id, kind, title, body,
    email: email && user.email && user.emailUpdates !== false ? 'waiting' : 'none',
    nextTryAt: new Date(),
  }]);
};

const noteStatus = (order, status) => tell(order, NEWS[status]?.(order));
const notePayment = (order, kind, text) => tell(order, {
  received: () => ({ kind: 'payment_received', title: 'We have received your payment', body: `Order ${order.orderNumber}` }),
  problem: () => ({ kind: 'payment_problem', email: true, title: `We could not find your payment for order ${order.orderNumber}`, body: `${text}. Open the order to send the reference again.` }),
  refunded: () => ({ kind: 'refund', email: true, title: `Refund for order ${order.orderNumber}`, body: `${rupees(text)} was given back.` }),
}[kind]());
const noteReply = (order, reply) => tell(order, { kind: 'reply', email: true, title: `The restaurant answered your feedback on order ${order.orderNumber}`, body: reply });

/** Show new notices in the open app. */
const showLive = async (userId) => {
  const fresh = await Notification.find({ user: userId, told: false }).sort({ createdAt: 1 }).lean();
  for (const notice of fresh) {
    const { modifiedCount } = await Notification.updateOne({ _id: notice._id, told: false }, { $set: { told: true } });
    if (modifiedCount) emitEvent(String(userId), 'notification', { _id: notice._id, order: notice.order, kind: notice.kind, title: notice.title, body: notice.body });
  }
};

/** Send the emails that are waiting. Each one is claimed first, so it is sent once. */
const sendEmails = async (now = new Date(), only = {}) => {
  // Without a mail server they keep waiting, until it is too late for them.
  await Notification.updateMany({ email: 'waiting', createdAt: { $lt: new Date(now.getTime() - TOO_LATE) } }, { $set: { email: 'failed' } });
  for (;;) {
    const notice = await Notification.findOneAndUpdate(
      { ...only, email: 'waiting', nextTryAt: { $lte: now } },
      { $set: { email: 'sending' }, $inc: { tries: 1 } },
      { sort: { createdAt: 1 }, returnDocument: 'after' }
    ).populate('order').lean();
    if (!notice) return;
    const user = await User.findById(notice.user).select('email').lean();
    const sent = Boolean(user) && await sendNoticeEmail(user.email, notice);
    const next = sent ? 'sent' : user && notice.tries < MAX_TRIES ? 'waiting' : 'failed';
    await Notification.updateOne({ _id: notice._id }, { $set: { email: next, nextTryAt: new Date(now.getTime() + RETRY_AFTER) } });
  }
};

/** After a change is saved. Never fails: the change itself is done. */
const sendNotices = async (order) => {
  const userId = order.user?._id || order.user;
  if (!userId || order.source === 'counter') return;
  try {
    await showLive(userId);
    await sendEmails(new Date(), { user: userId });
  } catch (error) {
    console.error('Notices could not be sent:', error.message);
  }
};

module.exports = { noteStatus, notePayment, noteReply, sendNotices, sendEmails };
