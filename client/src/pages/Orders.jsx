import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import CancelOrder from '../components/CancelOrder';
import NextDeliveryBanner from '../components/NextDeliveryBanner';
import OrderTabs from '../components/OrderTabs';
import { PastOrder } from './OrderHistory';
import StatusBadge from '../components/StatusBadge';
import { Empty, Loading, Notice, PageHead } from '../components/ui';
import { useSocket } from '../hooks/useSocket';
import { getMyOrders } from '../services/orderService';
import { money } from '../utils/money';
import { itemNames, numberOf } from '../utils/orderText';

const Orders = () => {
  const [state, setState] = useState({ loading: true, failed: false, orders: [], past: [] });
  const [attempt, setAttempt] = useState(0);
  const { siteUpdate } = useSocket();
  const reload = () => setAttempt((n) => n + 1);

  useEffect(() => {
    let current = true;
    Promise.all([getMyOrders({ state: 'active', limit: 50 }), getMyOrders({ state: 'finished', limit: 2 }).catch(() => ({ orders: [] }))])
      .then(([active, past]) => { if (current) setState({ loading: false, failed: false, orders: active.orders, past: past.orders }); })
      .catch((error) => { console.error('Orders could not be loaded', error); if (current) setState((old) => ({ ...old, loading: false, failed: true })); });
    return () => { current = false; };
  }, [siteUpdate, attempt]);

  const { loading, failed, orders, past } = state;
  const refused = orders.filter((o) => o.paymentStatus === 'rejected');
  return (
    <div className="dx-narrow pb-8">
      <PageHead title="My orders" className="!pb-4" />
      <OrderTabs />
      {loading ? <Loading label="Loading your orders" />
        : failed ? <Notice kind="error" title="Your orders could not be loaded" action={<button type="button" onClick={reload} className="dx-btn-ghost dx-small">Try again</button>}>Check your connection.</Notice>
          : (
            <>
              <NextDeliveryBanner />
              {orders.length === 0 && <Empty icon={ShoppingBag} title="No active orders" action={<Link to="/menu" className="dx-btn-primary">See the menu</Link>}>When you order, you can follow it here.</Empty>}
              <ul className="space-y-4">
                {orders.map((order) => (
                  <li key={order._id} aria-label={`Order ${numberOf(order)}`} className="dx-card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="dx-h3 dx-break">{numberOf(order)}</h2><StatusBadge order={order} /></div>
                    <p className="dx-help mt-2.5 mb-4 dx-break">{itemNames(order.orderItems)} · {money(order.totalPrice)}{order.orderType === 'pickup' ? ' · Pickup' : ''}</p>
                    <div className="flex flex-wrap gap-2.5">
                      {order.status === 'PENDING'
                        ? <><Link to={`/track/${order._id}`} className="dx-btn-ghost dx-small" aria-label={`Details of order ${numberOf(order)}`}>Details</Link><CancelOrder order={order} onDone={reload} /></>
                        : <Link to={`/track/${order._id}`} className="dx-btn-primary w-full">Track order</Link>}
                    </div>
                  </li>
                ))}
              </ul>
              {refused.map((order) => <Notice key={order._id} kind="error" className="mt-4" title={`Payment for ${numberOf(order)} not found`} action={<Link to={`/track/${order._id}`} aria-label={`Fix the payment of ${numberOf(order)}`} className="dx-btn-ghost dx-small">Fix</Link>}>Send the reference again.</Notice>)}
              {past.length > 0 && <section aria-labelledby="delivered" className="mt-7"><h2 id="delivered" className="dx-h3 mb-3">Past orders</h2><ul className="space-y-3">{past.map((order) => <PastOrder key={order._id} order={order} />)}</ul></section>}
            </>
          )}
    </div>
  );
};

export default Orders;
