import { useEffect, useState, useCallback } from 'react';
import { getMyOrders } from '../services/orderService';
import { Link } from 'react-router-dom';
import { ShoppingBag, Clock, ChevronRight, Package, RotateCcw, Loader2 } from 'lucide-react';
import { useSocket } from '../hooks/useSocket';
import OrderDetailModal from '../components/OrderDetailModal';
import { statusLabel } from '../utils/statusLabel';
import useReorder from '../hooks/useReorder';

const groupOrdersByTime = (orders) => {
  const now = new Date();
  const groups = { 'This week': [], 'Last week': [], '2 weeks ago': [], '3 weeks ago': [] };
  orders.forEach((order) => {
    const createdAt = new Date(order.createdAt);
    const diffDays = Math.ceil(Math.abs(now - createdAt) / (1000 * 60 * 60 * 24));
    if (diffDays <= 7) groups['This week'].push(order);
    else if (diffDays <= 14) groups['Last week'].push(order);
    else if (diffDays <= 21) groups['2 weeks ago'].push(order);
    else if (diffDays <= 28) groups['3 weeks ago'].push(order);
    else {
      const monthYear = createdAt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      if (!groups[monthYear]) groups[monthYear] = [];
      groups[monthYear].push(order);
    }
  });
  Object.keys(groups).forEach((key) => {
    if (groups[key].length === 0) delete groups[key];
  });
  return groups;
};

const OrderHistory = ({ hideHeader = false }) => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [size, setSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const { siteUpdate } = useSocket();
  const { handleReorder, reordering } = useReorder();

  const fetchOrders = useCallback(async () => {
    try {
      const data = await getMyOrders({ state: 'finished', limit: size });
      setOrders(data.orders);
      setTotal(data.total);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [size]);

  useEffect(() => { fetchOrders(); }, [fetchOrders, siteUpdate]);

  const groupedOrders = groupOrdersByTime(orders);
  const Heading = hideHeader ? 'h2' : 'h1';

  return (
    <div className={`container mx-auto ${hideHeader ? 'px-4 sm:px-6 py-6' : 'px-4 sm:px-6 py-8 sm:py-12'} max-w-6xl`}>
      {!hideHeader && (
        <div className="mb-10">
          <h1 className="text-4xl sm:text-5xl font-serif font-bold text-white mb-2">Order history</h1>
          <p className="dx-help">Your past orders. Reorder a favourite or open an order to see its details.</p>
        </div>
      )}
      {hideHeader && <Heading className="sr-only">Completed orders</Heading>}

      {loading ? (
        <div role="status" aria-label="Loading order history" className="space-y-4">
          {[0, 1, 2].map((i) => <div key={i} className="dx-skeleton h-32" />)}
          <p className="dx-help">Loading your completed orders…</p>
        </div>
      ) : loadError ? (
        <div role="alert" className="dx-alert-error">
          <p className="flex-1">We could not load your order history. Please check your connection and try again.</p>
          <button type="button" onClick={fetchOrders} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      ) : orders.length === 0 ? (
        <div className="dx-empty">
          <div className="w-16 h-16 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-5">
            <Package className="w-8 h-8 text-gold" aria-hidden="true" />
          </div>
          <h2 className="text-xl text-white font-serif font-bold mb-2">No completed orders yet</h2>
          <p className="mb-6">Once an order is delivered, it will appear here so you can reorder it easily.</p>
          <Link to="/menu" className="dx-btn-primary">Browse the menu</Link>
        </div>
      ) : (
        <div className="space-y-10">
          {Object.entries(groupedOrders).map(([group, groupOrders]) => (
            <section key={group} aria-label={`Orders from ${group.toLowerCase()}`} className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="h-px bg-white/10 flex-1" aria-hidden="true" />
                <h2 className="text-xs font-black uppercase tracking-[0.3em] text-gold">{group}</h2>
                <div className="h-px bg-white/10 flex-1" aria-hidden="true" />
              </div>

              <ul className="space-y-4">
                {groupOrders.map((order) => {
                  const orderNumber = order.orderNumber || order._id?.slice(-8).toUpperCase();
                  const items = order.orderItems || [];
                  return (
                    <li key={order._id} className="dx-card p-5 sm:p-6 flex flex-col sm:flex-row min-w-0 items-start sm:items-center gap-5">
                      <div className="flex flex-wrap gap-2 shrink-0 max-w-full" aria-hidden="true">
                        {items.slice(0, 3).map((item, idx) => (
                          item.image ? (
                            <img key={idx} src={item.image} alt="" className="w-14 h-14 rounded-2xl object-cover border border-white/10" />
                          ) : (
                            <span key={idx} className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
                              <Package className="w-5 h-5 text-muted" />
                            </span>
                          )
                        ))}
                        {items.length > 3 && (
                          <span className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-xs text-muted font-black">
                            +{items.length - 3}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 w-full">
                        <div className="flex flex-wrap items-center gap-3 mb-2">
                          <h3 className="text-lg font-bold text-white dx-break">Order #{orderNumber}</h3>
                          <span className={`dx-badge ${order.status === 'DELIVERED' ? 'dx-badge-success' : 'dx-badge-error'}`}>Status: {statusLabel(order.status, order)}</span>
                        </div>
                        <p className="text-sm text-muted mb-2 dx-break">
                          {items.map((i) => `${i.qty} × ${i.name}`).join(', ')}
                        </p>
                        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
                          <span className="flex items-center gap-1.5">
                            <Clock className="w-4 h-4" aria-hidden="true" />
                            {new Date(order.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                            {items.length} item{items.length === 1 ? '' : 's'}
                          </span>
                          <span className="font-bold text-white">
                            Total: <span className="text-gold">Rs. {order.totalPrice?.toFixed(0) ?? '—'}</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => handleReorder(order._id)}
                          disabled={reordering}
                          aria-label={`Reorder order ${orderNumber}`}
                          className="dx-btn-primary flex-1 sm:flex-none"
                        >
                          {reordering
                            ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            : <RotateCcw className="w-4 h-4" aria-hidden="true" />}
                          {reordering ? 'Adding…' : 'Reorder'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          aria-label={`View details of order ${orderNumber}`}
                          className="dx-btn-ghost flex-1 sm:flex-none"
                        >
                          Details <ChevronRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {total > orders.length && (size < 200
            ? <button type="button" onClick={() => setSize(size + 10)} className="dx-btn-ghost w-full">Show older orders</button>
            : <p className="dx-help text-center">Only your last 200 orders are listed.</p>)}
        </div>
      )}

      <OrderDetailModal
        order={selectedOrder}
        isOpen={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
      />
    </div>
  );
};

export default OrderHistory;
