import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bike, Download, MapPin, Phone, Receipt, ShoppingBag, Store, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import CancelOrder from '../components/CancelOrder';
import OrderItems from '../components/OrderItems';
import OrderProgress from '../components/OrderProgress';
import OrderStatusStepper from '../components/OrderStatusStepper';
import PaymentRetry from '../components/PaymentRetry';
import PayOnline from '../components/PayOnline';
import ReviewCard from '../components/ReviewCard';
import RouteDrawing from '../components/RouteDrawing';
import StatusBadge from '../components/StatusBadge';
import { Empty, Loading, Notice, PageHead, Sum } from '../components/ui';
import { useOrderTracking } from '../hooks/useOrderTracking';
import useReorder from '../hooks/useReorder';
import { downloadReceipt } from '../services/orderService';
import { useCollectAt } from '../services/settingsService';
import { clock, money } from '../utils/money';
import { methodText, paymentText } from '../utils/paymentText';

const RIDING = ['OUT_FOR_DELIVERY', 'PICKED_UP', 'ARRIVED'];
const Line = ({ icon: Icon, title, text, children }) => (
  <div className="flex items-center gap-4 py-3.5"><span className="dx-tile"><Icon className="w-5 h-5" aria-hidden="true" /></span><p className="flex-1 min-w-0"><span className="block font-semibold dx-break">{title}</span>{text && <span className="block text-sm text-soft dx-break">{text}</span>}</p>{children}</div>
);

/** What is happening now, in a title and a sentence. */
const news = (order, pickup) => {
  const rider = order.rider?.name || 'The rider';
  const at = order.estimatedDeliveryTime && new Date(order.estimatedDeliveryTime) > new Date() ? clock(order.estimatedDeliveryTime) : '';
  if (order.status === 'CANCELLED') return ['This order was cancelled', order.cancelReason ? `Reason: ${order.cancelReason}` : 'If you paid already, please contact the restaurant about your payment.'];
  if (order.status === 'DELIVERED') return [pickup ? 'Collected' : 'Delivered', 'Enjoy your meal.'];
  if (order.status === 'DELIVERY_FAILED') return ['We could not deliver your order', 'The rider could not hand it over. Please call the restaurant to agree what happens next.'];
  if (order.status === 'ARRIVED') return ['Your food is at the door', `${rider} has arrived.`];
  if (pickup && order.status === 'READY_FOR_DELIVERY') return ['Ready to collect', 'Show your order number at the counter.'];
  const doing = RIDING.includes(order.status) ? `${rider} is heading to your address`
    : order.status === 'PENDING' ? (order.paymentStatus === 'pending' ? 'We are checking your payment, then the kitchen starts' : 'Waiting for the restaurant to start')
      : order.status === 'PREPARING' ? 'The kitchen is cooking your food'
        : pickup ? 'Your food is almost ready' : 'Your food is ready and waits for a rider';
  if (at) return [`${pickup ? 'Ready' : 'Arriving'} at about ${at}`, doing];
  return [RIDING.includes(order.status) ? 'Your food is on its way' : order.status === 'PENDING' ? 'We have your order' : 'Your food is being made', doing];
};

const TrackOrderPage = () => {
  const { id } = useParams();
  const { order, loading, error, missing, isLive, finished, refresh } = useOrderTracking(id);
  const collectAt = useCollectAt(order);
  const { handleReorder, reordering } = useReorder();
  const [busy, setBusy] = useState(false);

  if (loading) return <div className="dx-narrow py-8"><Loading label="Loading your order" /></div>;
  if (!order) {
    return (
      <div className="dx-narrow py-8">
        <Empty icon={ShoppingBag} title={missing ? 'Order not found' : 'This order could not be loaded'} action={<div className="flex flex-wrap justify-center gap-3">{!missing && <button type="button" onClick={refresh} className="dx-btn-primary">Try again</button>}<Link to="/orders" className="dx-btn-ghost">Back to my orders</Link></div>}>{missing ? 'It may not exist, or it may belong to another account.' : <span role="alert">{error}</span>}</Empty>
      </div>
    );
  }
  const receipt = async () => {
    setBusy(true);
    try { await downloadReceipt(order.orderId, order.orderNumber); } catch { toast.error('The receipt could not be downloaded'); } finally { setBusy(false); }
  };
  const pickup = order.orderType === 'pickup';
  const riding = RIDING.includes(order.status);
  const active = !finished && order.status !== 'DELIVERY_FAILED';
  const drawn = active && !pickup;
  const address = order.shippingAddress || {};
  const addressLine = [address.address || address.streetAddress, address.landmark, address.area, address.city].filter(Boolean).join(', ');
  const count = order.orderItems.reduce((sum, i) => sum + i.qty, 0);
  const [title, text] = news(order, pickup);
  const refused = order.paymentStatus === 'rejected' && order.status !== 'CANCELLED';

  return (
    <div className="dx-wide pb-10">
      <PageHead title={`Order #${order.orderNumber || id.slice(-8).toUpperCase()}`} backTo="/orders" className="!pb-2 md:!pb-8"><span className="hidden md:inline"><StatusBadge order={order} /></span></PageHead>
      <p className="md:hidden pb-4"><StatusBadge order={order} /></p>
      {error && <Notice kind="warning" className="mb-5" title="The latest update could not be loaded" action={<button type="button" onClick={refresh} className="dx-btn-ghost dx-small">Try again</button>}>This is the last known status.</Notice>}
      <div className="grid lg:grid-cols-[1fr_440px] gap-6 lg:gap-12 items-start">
        <div className="min-w-0 space-y-5">
          <section aria-labelledby="now-title" className={`${drawn ? '-mx-5 md:mx-0 bg-card md:rounded-[32px] md:border md:border-line overflow-hidden md:grid md:grid-cols-2 lg:block' : 'dx-card'}`}>
            {drawn && <RouteDrawing riding={riding} arrived={order.status === 'ARRIVED'} />}
            <div className={`relative p-5 md:p-7 ${drawn ? 'bg-card rounded-t-[28px] -mt-7 md:mt-0 md:rounded-none lg:rounded-t-[28px] lg:-mt-7' : ''}`}>
              <h2 id="now-title" role="status" className="font-extrabold text-[1.75rem] md:text-[2rem] leading-tight">{title}</h2>
              {order.status !== 'CANCELLED' && <div className="mt-4"><OrderStatusStepper currentStatus={order.status} orderType={order.orderType} /></div>}
              <p className="dx-help mt-3 dx-break">{text}</p>
              <div className="mt-2 divide-y divide-line">
                {!pickup && order.rider && active && (
                  <Line icon={Bike} title={order.rider.name || 'Your rider'} text={order.rider.phone || 'You can call once the food is on its way'}>
                    {order.rider.phone && <a href={`tel:${order.rider.phone}`} aria-label={`Call rider: ${order.rider.phone}`} className="dx-plus"><Phone className="w-5 h-5" aria-hidden="true" /></a>}
                  </Line>
                )}
                {active && <Line icon={ShoppingBag} title={`Order #${order.orderNumber}`} text={`${count} ${count === 1 ? 'item' : 'items'} · ${money(order.totalPrice)} · ${methodText(order.paymentMethod)}`}><a href="#details" className="dx-btn-ghost dx-small lg:hidden">Details</a></Line>}
              </div>
              {active && <p className="text-sm text-soft mt-1">{isLive ? 'This page updates by itself.' : 'Checked every 15 seconds.'}</p>}
              {order.canCancel && <div className="mt-4"><CancelOrder order={order} onDone={refresh} className="dx-btn-danger w-full">Cancel order</CancelOrder></div>}
              {order.status === 'DELIVERED' && <button type="button" disabled={reordering} onClick={() => handleReorder(order.orderId)} className="dx-btn-primary w-full mt-4">{reordering ? 'Adding…' : 'Order it again'}</button>}
            </div>
          </section>
          {refused && <section aria-label="Check your payment" className="dx-card p-5 md:p-6"><PaymentRetry order={order} note={order.paymentNote} /></section>}
          {order.paymentMethod === 'Online' && !order.isPaid && order.status !== 'CANCELLED' && <PayOnline orderId={order.orderId} onPaid={refresh} />}
          <ReviewCard order={order} onSent={refresh} />
        </div>
        <div id="details" className="min-w-0 scroll-mt-4">
          <section aria-labelledby="items-title" className="dx-card p-5 md:p-6">
            <h2 id="items-title" className="sr-only">What you ordered</h2>
            <OrderItems items={order.orderItems} />
            <dl className="space-y-2 border-t border-line mt-4 pt-4">
              <Sum label="Food" value={order.itemsPrice} />
              {order.discount > 0 && <Sum label={order.rewardName || 'Reward'} value={-order.discount} />}
              <Sum label="Tax" value={order.taxPrice} />
              {!pickup && <Sum label={order.deliveryZoneName ? `Delivery, ${order.deliveryZoneName}` : 'Delivery'} value={order.shippingPrice} />}
              <Sum strong label="Total" value={order.totalPrice} />
            </dl>
          </section>
          <div className="mt-2 px-1">
            <Line icon={pickup ? Store : MapPin} title={pickup ? 'Pickup' : address.label || 'Delivery address'} text={[pickup ? collectAt : addressLine || 'Address not recorded', address.phoneNumber].filter(Boolean).join(' · ')} />
            {order.specialInstructions && <Line icon={Receipt} title="Your note" text={order.specialInstructions} />}
            <Line icon={Wallet} title={methodText(order.paymentMethod)}><span className={`dx-badge ${order.isPaid ? 'dx-badge-success' : refused ? 'dx-badge-error' : 'dx-badge-warning'}`}>{paymentText(order)}</span></Line>
          </div>
          <button type="button" disabled={busy} onClick={receipt} className="dx-btn-ghost w-full mt-3"><Download className="w-5 h-5" aria-hidden="true" />{busy ? 'Preparing…' : 'Download receipt'}</button>
          <section aria-labelledby="steps-title" className="mt-7 px-1"><h2 id="steps-title" className="dx-h3 mb-3">So far</h2><OrderProgress timeline={order.timeline} order={order} /></section>
        </div>
      </div>
    </div>
  );
};

export default TrackOrderPage;
