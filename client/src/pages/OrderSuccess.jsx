import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import OnlinePaymentStatus from '../components/OnlinePaymentStatus';
import { Loading, Notice } from '../components/ui';
import { getOrderById } from '../services/orderService';
import { clock, money } from '../utils/money';
import { methodText } from '../utils/paymentText';

const expected = (order) => {
  const pickup = order.orderType === 'pickup';
  if (!order.estimatedDeliveryTime) return pickup ? 'We will tell you when it is ready.' : 'We will tell you when it is on its way.';
  const [from, to] = [clock(order.estimatedFrom || order.estimatedDeliveryTime), clock(order.estimatedDeliveryTime)];
  return `Expect it ${from === to ? `at about ${to}` : `between ${from} and ${to}`}.`;
};

const OrderSuccess = () => {
  const [params] = useSearchParams();
  const orderId = params.get('id');
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(Boolean(orderId));
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    if (!orderId) return;
    try { setOrder(await getOrderById(orderId)); setFailed(false); } catch { setFailed(true); } finally { setLoading(false); }
  }, [orderId]);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);

  if (loading) return <div className="dx-narrow py-10"><Loading label="Loading your order" /></div>;
  const page = 'min-h-dvh md:min-h-0 bg-peach md:rounded-[32px] md:max-w-[620px] md:mx-auto px-5 md:px-12 pt-10 pb-10 md:py-12';

  if (order?.paymentMethod === 'Online' && !order.isPaid) {
    return <div className={page}><OnlinePaymentStatus key={order.orderId} order={order} cancelled={params.has('cancelled')} onPaid={load} /><Link to="/orders" className="dx-btn-ghost w-full mt-3">See my orders</Link></div>;
  }
  const checking = order?.paymentStatus === 'pending';
  const picture = order?.orderItems?.find((item) => item.image)?.image;
  return (
    <div className={page}>
      {picture && <img src={picture} alt="" className="dx-dish w-full max-w-[340px] aspect-[4/3] object-cover rounded-[28px] mx-auto mb-9" />}
      {order?.orderNumber && <p className="dx-badge dx-badge-success">Order #{order.orderNumber} placed</p>}
      <h1 className="dx-title mt-3 mb-3">{checking ? 'We have your order' : 'The kitchen has your order'}</h1>
      <p role="status" className="dx-help text-ink">{order ? expected(order) : 'Thank you. Your order is with the restaurant.'}{checking && ` We are checking your ${methodText(order.paymentMethod)} payment, then the kitchen starts.`}</p>
      {order && <p className="font-semibold mt-2">Total {money(order.totalPrice)}</p>}
      {failed && <Notice kind="warning" className="mt-5" title="Its details could not be loaded here" action={<button type="button" onClick={load} className="dx-btn-ghost dx-small">Try again</button>}>Your order was placed. You can also see it under your orders.</Notice>}
      {!orderId && <Notice kind="warning" className="mt-5">This link has no order number. Your orders page has everything.</Notice>}
      <div className="mt-6 space-y-3">
        <Link to={orderId ? `/track/${orderId}` : '/orders'} className="dx-btn-primary w-full">{orderId ? 'Track my order' : 'See my orders'}</Link>
        <Link to="/" className="dx-btn-ghost w-full">Go to home</Link>
      </div>
    </div>
  );
};

export default OrderSuccess;
