const METHODS = { cod: 'Cash', cash: 'Cash', Bank: 'Bank transfer', Wallet: 'Wallet', Online: 'Online payment' };
export const methodText = (method) => METHODS[method] || method;

/** How far the payment of an order is. */
export const paymentText = (order) => {
  if (order.refundedAmount > 0) return order.refundedAmount >= (order.paidAmount ?? order.totalPrice) ? 'Refunded' : `Rs. ${order.refundedAmount} refunded`;
  if (order.isPaid) return 'Paid';
  if (order.paymentStatus === 'partly_paid') return `Rs. ${order.paidAmount} paid, the rest is not paid yet`;
  return { pending: 'We are checking your payment', rejected: 'Payment not found' }[order.paymentStatus] || 'Not paid yet';
};
