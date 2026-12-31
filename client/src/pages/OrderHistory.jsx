import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, Utensils } from 'lucide-react';
import OrderTabs from '../components/OrderTabs';
import StatusBadge from '../components/StatusBadge';
import { Empty, Loading, Notice, PageHead } from '../components/ui';
import { useSocket } from '../hooks/useSocket';
import useReorder from '../hooks/useReorder';
import { getMyOrders } from '../services/orderService';
import { day, money } from '../utils/money';
import { itemNames, numberOf } from '../utils/orderText';
import { useNewest } from '../hooks/useNewest';

/** An order that is over, with a way to order it again. */
export const PastOrder = ({ order }) => {
  const { handleReorder, reordering } = useReorder();
  const picture = order.orderItems?.find((item) => item.image)?.image;
  return (
    <li className="relative dx-card p-2.5 pr-3 flex flex-wrap items-center gap-3 md:gap-4 min-w-0 transition duration-200 hover:shadow-float">
      {picture ? <img src={picture} alt="" className="dx-picture w-[84px] h-[84px]" /> : <span className="dx-tile w-[84px] h-[84px] rounded-[20px]"><Utensils className="w-6 h-6" aria-hidden="true" /></span>}
      <div className="flex-1 min-w-[7rem]">
        <h3 className="font-sans font-bold text-base tracking-normal line-clamp-2"><Link to={`/track/${order._id}`} aria-label={`Order ${numberOf(order)}: ${itemNames(order.orderItems)}`} className="after:absolute after:inset-0 after:rounded-[28px]">{itemNames(order.orderItems)}</Link></h3>
        <p className="text-sm text-soft">{day(order.createdAt)} · {numberOf(order)}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="dx-price">{money(order.totalPrice)}</span>{order.status !== 'DELIVERED' && <StatusBadge order={order} />}</p>
      </div>
      <button type="button" onClick={() => handleReorder(order._id)} disabled={reordering} aria-label={`Reorder order ${numberOf(order)}`} className="dx-btn-ghost dx-small relative z-10">{reordering ? 'Adding…' : 'Reorder'}</button>
    </li>
  );
};

const byMonth = (orders) => Object.entries(Object.groupBy
  ? Object.groupBy(orders, (o) => new Date(o.createdAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }))
  : { 'Past orders': orders });

const OrderHistory = () => {
  const [state, setState] = useState({ loading: true, failed: false, orders: [], total: 0 });
  const [size, setSize] = useState(10);
  const { siteUpdate } = useSocket();
  const newest = useNewest();
  const load = useCallback(async () => {
    const isNewest = newest();
    try {
      const { orders, total } = await getMyOrders({ state: 'finished', limit: size });
      if (isNewest()) setState({ loading: false, failed: false, orders, total });
    } catch { if (isNewest()) setState((old) => ({ ...old, loading: false, failed: true })); }
  }, [size, newest]);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load, siteUpdate]);
  const { loading, failed, orders, total } = state;
  return (
    <div className="dx-narrow pb-8">
      <PageHead title="My orders" className="!pb-4" />
      <OrderTabs />
      {loading ? <Loading label="Loading your past orders" />
        : failed ? <Notice kind="error" title="Your past orders could not be loaded" action={<button type="button" onClick={load} className="dx-btn-ghost dx-small">Try again</button>}>Check your connection.</Notice>
          : orders.length === 0 ? <Empty icon={ShoppingBag} title="No past orders yet" action={<Link to="/menu" className="dx-btn-primary">See the menu</Link>}>Once an order is delivered, you can order it again from here.</Empty>
            : (
              <div className="space-y-7">
                {byMonth(orders).map(([month, list]) => <section key={month} aria-label={month}><h2 className="dx-h3 mb-3">{month}</h2><ul className="space-y-3">{list.map((order) => <PastOrder key={order._id} order={order} />)}</ul></section>)}
                {total > orders.length && (size < 200 ? <button type="button" onClick={() => setSize(size + 10)} className="dx-btn-ghost w-full">Show older orders</button> : <p className="dx-help text-center">Only your last 200 orders are listed.</p>)}
              </div>
            )}
    </div>
  );
};

export default OrderHistory;
