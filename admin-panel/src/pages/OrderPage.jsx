import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Bike, Check, ChevronLeft, CircleX } from 'lucide-react';
import api, { socket } from '../services/api';
import PageTitle from '../components/PageTitle';
import ReceiptButtons from '../components/ReceiptButtons';
import { Card, Chips, Item, LoadError, Notice, Pairs } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { actionLabel, stepsOf, useOrderActions } from '../hooks/useOrderActions';
import { mayOpen } from '../utils/pageAccess';
import { spaced } from '../utils/spaced';
import { customerName, dueOf, errorText, FAILURE_REASONS, orderName, orderType, rupees, statusLabel, timeText } from '../utils/orderText';
import { useNewest } from '../hooks/useNewest';

const STAGES = [['New', ['PENDING', 'RECEIVED']], ['Cooking', ['PREPARING', 'COOKED', 'PACKED']], ['Ready', ['READY_FOR_DELIVERY', 'DISPATCHED']], ['On the way', ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED']], ['Delivered', ['DELIVERED']]];

/** The way of the order, as a bar with the time of each step. */
const Stages = ({ order }) => {
  const stages = STAGES.filter(([name]) => name !== 'On the way' || orderType(order) === 'Delivery').map(([name, statuses]) => [name === 'Delivered' && orderType(order) !== 'Delivery' ? 'Handed over' : name, statuses]);
  const at = stages.findIndex(([, statuses]) => statuses.includes(order.status));
  return (
    <ol aria-label="Progress" className="grid grid-flow-col auto-cols-fr gap-2">
      {stages.map(([name, statuses], i) => {
        const step = (order.statusHistory || []).find((s) => statuses.includes(s.status));
        const finished = i < at || order.status === 'DELIVERED';
        return <li key={name} aria-current={i === at ? 'step' : undefined} className="min-w-0"><span aria-hidden="true" className={`block h-2 rounded-full mb-2 ${finished ? 'bg-ok' : i === at ? 'bg-brand' : 'bg-sand'}`} /><span className={`text-[13px] sm:text-[15px] ${i === at ? 'font-bold' : ''}`}>{name} {step && i <= at && <span className="whitespace-nowrap">{timeText(step.timestamp)}</span>}</span></li>;
      })}
    </ol>
  );
};

const paymentState = (order) => {
  if (order.isPaid) return ['Received', 'dx-badge-success'];
  if (order.paymentStatus === 'pending') return ['To check', 'dx-badge-warning'];
  if (order.paymentStatus === 'rejected') return ['Transfer not found', 'dx-badge-error'];
  return [`${rupees(dueOf(order))} to pay`, 'dx-badge-warning'];
};

const choicesOf = (item) => [item.variantName, ...(item.selectedOptions || []).map((o) => o.optionName), item.notes && `Note: ${item.notes}`].filter(Boolean).join(' · ');

const OrderPage = () => {
  const { number } = useParams();
  const { state } = useLocation();
  const { can } = useAuth();
  const [order, setOrder] = useState(state?.order || null);
  const [error, setError] = useState('');

  const newest = useNewest();
  const load = useCallback(() => {
    const isNewest = newest();
    return api.get('/orders', { params: { search: number, limit: 50 } })
      .then(({ data }) => {
        if (!isNewest()) return;
        const fresh = data.orders.find((o) => o.orderNumber === number || o._id === number);
        if (fresh) { setOrder(fresh); setError(''); } else setError('This order was not found. It may belong to another branch.');
      }).catch((err) => { if (isNewest()) setError(errorText(err, 'The order could not be loaded. Check your connection.')); });
  }, [number, newest]);
  useEffect(() => {
    load();
    const live = spaced(load);
    const timer = setInterval(load, 30000);
    socket.on('orderUpdate', live);
    return () => { clearInterval(timer); live.stop(); socket.off('orderUpdate', live); };
  }, [load]);
  const actions = useOrderActions(load);

  const back = <Link to="/orders" className="dx-btn-ghost"><ChevronLeft className="w-4 h-4" aria-hidden="true" />All orders</Link>;
  if (!order) return <div className="space-y-6"><PageTitle title="Order" actions={back} />{error ? <LoadError message={error} onRetry={load} /> : <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading the order…</span></div>}</div>;

  const type = orderType(order);
  const over = ['DELIVERED', 'CANCELLED'].includes(order.status);
  const [paid, paidLook] = paymentState(order);
  const address = [order.shippingAddress?.address, order.shippingAddress?.landmark, order.shippingAddress?.area, order.shippingAddress?.city].filter(Boolean).join(', ');
  const by = (step) => (step.role === 'customer' ? 'Customer' : step.role ? step.role[0].toUpperCase() + step.role.slice(1) : '');
  return (
    <div className="space-y-[22px]">
      <PageTitle title={`Order ${orderName(order)}`} actions={<>{back}<ReceiptButtons order={order} />{order.nextStatuses?.includes('CANCELLED') && <button type="button" disabled={actions.busy} onClick={() => actions.cancel(order)} className="dx-btn-danger">Cancel order</button>}</>}>
        Placed {new Date(order.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true })} {order.source === 'counter' ? 'at the counter' : 'in the app'} · {type}
      </PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {order.status === 'CANCELLED' ? <Notice kind="error" title="Cancelled">{order.cancelReason}</Notice> : <Stages order={order} />}
      {order.status === 'DELIVERY_FAILED' && <Notice kind="error" title="Not delivered">{(order.deliveryFailures || []).map((f) => `${FAILURE_REASONS[f.reason]}${f.note ? `: ${f.note}` : ''}${f.riderName ? ` (${f.riderName})` : ''}`).join(' · ')}</Notice>}
      {stepsOf(order).length > 0 && <div className="flex flex-wrap gap-2.5">{stepsOf(order).map((to, i) => <button key={to} type="button" disabled={actions.busy} onClick={() => actions.moveTo(order, to)} className={i ? 'dx-btn-ghost' : 'dx-btn-primary'}>{actionLabel(order, to)}</button>)}{order.nextStatuses?.includes('DELIVERY_FAILED') && <button type="button" disabled={actions.busy} onClick={() => actions.reportFailed(order)} className="dx-btn-ghost">Not delivered</button>}</div>}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-[22px] items-start">
        <div className="space-y-[22px] min-w-0">
          <Card title="Dishes">
            <div className="border border-line rounded-[20px] overflow-hidden mb-5"><div className="dx-table-wrap"><table className="w-full !min-w-0 sm:!min-w-[440px] text-left">
              <thead><tr><th scope="col" className="px-4 py-3">Dish</th><th scope="col" className="px-4 py-3 max-sm:hidden">Choices</th><th scope="col" className="px-4 py-3 text-right">Qty</th><th scope="col" className="px-4 py-3 text-right">Price</th></tr></thead>
              <tbody className="divide-y divide-line">{(order.orderItems || []).map((item) => <tr key={item._id}><td className="px-4 py-4 font-semibold dx-break">{item.name}{choicesOf(item) && <span className="sm:hidden block text-sm font-normal text-soft">{choicesOf(item)}</span>}</td><td className="px-4 py-4 text-sm text-soft max-sm:hidden">{choicesOf(item) || '–'}</td><td className="px-4 py-4 text-right">{item.qty}</td><td className="px-4 py-4 text-right whitespace-nowrap">{rupees(item.price * item.qty)}</td></tr>)}</tbody>
            </table></div></div>
            <Pairs className="max-w-[360px]" rows={[['Food', rupees(order.itemsPrice)], order.discount > 0 && [order.reward?.name ? `Reward, ${order.reward.name}` : 'Reward', `−${rupees(order.discount)}`], ['Tax', rupees(order.taxPrice)], type === 'Delivery' && ['Delivery', rupees(order.shippingPrice)], ['Total', rupees(order.totalPrice), true]]} />
          </Card>
          <Card title="History"><ol>{[...(order.statusHistory || [])].reverse().map((step, i) => <li key={i}><Item icon={['CANCELLED', 'DELIVERY_FAILED'].includes(step.status) ? CircleX : Check} tone={['CANCELLED', 'DELIVERY_FAILED'].includes(step.status) ? 'error' : 'brand'} title={statusLabel(step.status)}>{[by(step), timeText(step.timestamp), step.reason].filter(Boolean).join(', ')}</Item></li>)}</ol></Card>
        </div>
        <div className="space-y-[22px] min-w-0">
          <Card title="Customer">
            <div className="space-y-2 text-[15px]"><p className="font-semibold dx-break">{customerName(order)}{order.guests ? `, ${order.guests} guests` : ''}</p>
              {order.shippingAddress?.phoneNumber && <p><a href={`tel:${order.shippingAddress.phoneNumber}`} className="dx-link !font-normal !text-ink">{order.shippingAddress.phoneNumber}</a></p>}
              {type === 'Delivery' && <p className="text-soft dx-break">{address || 'No address recorded'}{order.deliveryZoneName ? ` · ${order.deliveryZoneName}` : ''}</p>}
              {order.specialInstructions && <Notice kind="info">“{order.specialInstructions}”</Notice>}</div>
          </Card>
          {type === 'Delivery' && (order.riderName || order.mayAssignRider) && <Card title="Rider">
            <Item icon={Bike} title={order.riderName || 'Nobody yet'} className="!pt-0" />
            {order.mayAssignRider && <button type="button" disabled={actions.busy} onClick={() => actions.chooseRider(order)} className="dx-btn-ghost w-full">{order.status === 'DELIVERY_FAILED' ? 'Send again' : order.rider ? 'Change rider' : 'Choose rider'}</button>}
          </Card>}
          <Card title="Payment">
            <Pairs rows={[[order.paymentMethod, order.paymentReference || rupees(order.totalPrice)], order.receiptNumber && ['Receipt', order.receiptNumber], order.paidAmount > 0 && !order.isPaid && ['Paid so far', rupees(order.paidAmount)], order.refundedAmount > 0 && ['Refunded', rupees(order.refundedAmount)]]} />
            <p className="my-3"><span className={`dx-badge ${paidLook}`}>{paid}</span></p>
            {mayOpen(can, '/payments') && (order.isPaid || order.paymentStatus === 'pending') && <Link to="/payments" className="dx-btn-ghost w-full">{order.paymentStatus === 'pending' && !order.isPaid ? 'Check the transfer' : 'Open payments'}</Link>}
          </Card>
          {can('orders.manage') && !over && <Card title="Kitchen priority"><Chips label="Kitchen priority" options={[['normal', 'Normal'], ['urgent', 'Urgent'], ['vip', 'VIP']]} value={order.priority?.toLowerCase() || 'normal'} onChange={(priority) => actions.setPriority(order, priority)} /></Card>}
        </div>
      </div>
      {actions.dialogs}
    </div>
  );
};

export default OrderPage;
