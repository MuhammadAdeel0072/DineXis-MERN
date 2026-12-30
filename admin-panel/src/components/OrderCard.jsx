import { Link } from 'react-router-dom';
import { customerName, dishesText, dueOf, FAILURE_REASONS, isLate, orderName, orderPath, orderType, rupees, waitOf } from '../utils/orderText';

const money = (order) => {
  if (order.isPaid) return 'paid';
  if (order.paymentStatus === 'pending') return `${order.paymentMethod} to check`;
  return `${rupees(dueOf(order))} ${orderType(order) === 'Delivery' ? 'cash' : 'to pay'}`;
};
/** Where it goes and whether it is paid, in one line. */
const lineOf = (order) => {
  if (order.status === 'DELIVERY_FAILED') return FAILURE_REASONS[order.deliveryFailures?.at(-1)?.reason] || 'Not delivered';
  const type = orderType(order);
  return [order.riderName && type === 'Delivery' ? `Rider ${order.riderName}` : type, type === 'Delivery' ? order.shippingAddress?.area || order.deliveryZoneName : customerName(order) !== 'Guest' && customerName(order), money(order)].filter(Boolean).join(' · ');
};

/** One order on a board. The number opens it; `children` are its next steps. */
const OrderCard = ({ order, badge, children }) => {
  const failed = order.status === 'DELIVERY_FAILED';
  const late = isLate(order);
  const priority = { urgent: 'Urgent', vip: 'VIP' }[order.priority?.toLowerCase()];
  return (
    <article aria-label={`Order ${orderName(order)}`} className={`bg-card rounded-[20px] p-4 space-y-2.5 min-w-0 border ${late || failed ? 'border-danger shadow-[inset_0_0_0_1px_var(--color-danger)]' : 'border-line'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3><Link to={orderPath(order)} state={{ order }} className="inline-flex items-center min-h-11 -my-2 font-bold text-base hover:underline underline-offset-4">{orderName(order)}</Link></h3>
        <span className="flex flex-wrap gap-1.5">{priority && <span className="dx-badge dx-badge-gold">{priority}</span>}<span className={`dx-badge ${late || failed ? 'dx-badge-error' : ''}`}>{badge || (failed ? 'Not delivered' : `${waitOf(order)} min${late ? ', late' : ''}`)}</span></span>
      </div>
      <p className="text-[15px] dx-break">{dishesText(order)}</p>
      <p className="text-sm text-soft dx-break">{lineOf(order)}</p>
      {children}
    </article>
  );
};

/** A column of the board, with its colour, name and count. */
export const Column = ({ title, count, colour, empty = 'Nothing here.', children }) => (
  <section aria-label={title} className="bg-tint rounded-3xl p-3.5 space-y-3 min-w-0">
    <div className="flex items-center justify-between p-1"><h2 className="flex items-center gap-2 dx-h3"><span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: colour }} />{title}</h2><span className="font-semibold text-soft">{count}</span></div>
    {children?.length ? children : <p className="text-sm text-soft text-center py-8">{empty}</p>}
  </section>
);

export default OrderCard;
