import { useState, useEffect, useCallback, useRef } from 'react';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';
import { Clock, Truck, PackageCheck, ChefHat, AlertCircle, Search } from 'lucide-react';
import Dialog from '../components/Dialog';
import { useAuth } from '../hooks/useAuth';
import Pager from '../components/Pager';
import OrderDetails from '../components/OrderDetails';
import { RiderDialog, FailureDialog } from '../components/DeliveryDialogs';
import { statusLabel, statusBadge, orderName, orderType, customerName, rupees, errorText } from '../utils/orderText';

const TABS = [
  ['', 'All'], ['new', 'New'], ['kitchen', 'Cooking'], ['ready', 'Ready'], ['out', 'Out'], ['failed', 'Not delivered'], ['DELIVERED', 'Delivered'], ['CANCELLED', 'Cancelled'],
];
const CARDS = [
  { key: 'new', label: 'New orders', icon: Clock, color: 'text-gold' },
  { key: 'kitchen', label: 'Cooking', icon: ChefHat, color: 'text-orange-400' },
  { key: 'ready', label: 'Ready', icon: PackageCheck, color: 'text-green-400' },
  { key: 'out', label: 'Out for delivery', icon: Truck, color: 'text-blue-400' },
];
// Riders record these steps themselves from the rider app.
// A failed delivery needs a reason, so it has its own dialog.
const RIDER_STEPS = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED'];
const actionLabel = (order, to) => {
  if (to === 'RECEIVED') return 'Accept';
  if (to === 'PREPARING') return 'Start cooking';
  if (to === 'READY_FOR_DELIVERY') return 'Mark ready';
  if (to === 'DISPATCHED') return 'Offer to riders';
  if (to === 'DELIVERED') return orderType(order) === 'Delivery' ? 'Mark delivered' : 'Hand over';
  return statusLabel(to);
};

const OrderManagement = () => {
  const { can } = useAuth();
  const [data, setData] = useState({ orders: [], page: 1, pages: 1, total: 0, counts: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [filters, setFilters] = useState({ status: '', type: '', search: '', from: '', to: '' });
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [openId, setOpenId] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [delivery, setDelivery] = useState(null); // { kind: 'rider' | 'failed', order }
  const latest = useRef(0);

  const setFilter = (change) => { setFilters((old) => ({ ...old, ...change })); setPage(1); };

  const fetchOrders = useCallback(async () => {
    const request = ++latest.current;
    try {
      const params = { page, limit };
      for (const key of ['status', 'type', 'search']) if (filters[key]) params[key] = filters[key];
      if (filters.from) params.from = new Date(`${filters.from}T00:00:00`).toISOString();
      if (filters.to) params.to = new Date(`${filters.to}T23:59:59.999`).toISOString();
      const res = await api.get('/orders', { params });
      if (request !== latest.current) return; // a newer request is on its way
      setData(res.data);
      if (page > res.data.pages) setPage(res.data.pages);
      setError('');
    } catch (err) {
      if (request === latest.current) setError(errorText(err, 'Could not load orders.'));
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [page, limit, filters]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((old) => (old.search === searchText.trim() ? old : { ...old, search: searchText.trim() }));
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(fetchOrders, 300); };
    const poll = setInterval(fetchOrders, 30000); // when live updates are not available
    socket.on('orderUpdate', refresh);
    socket.on('newOrder', refresh);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      socket.off('orderUpdate', refresh);
      socket.off('newOrder', refresh);
    };
  }, [fetchOrders]);

  const change = async (order, work, done) => {
    if (busyId) return false;
    setBusyId(order._id);
    try {
      await work();
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(errorText(err, 'Could not change this order'));
      return false;
    } finally {
      setBusyId(null);
      fetchOrders(); // also after a refusal: someone else may have changed it
    }
  };

  const moveTo = (order, status) => change(
    order, () => api.put(`/orders/${order._id}/status`, { status }), `${orderName(order)}: ${statusLabel(status)}`
  );

  const setPriority = (order, priority) => change(
    order, () => api.patch(`/orders/${order._id}/priority`, { priority }), `${orderName(order)} is now ${priority}`
  );
  const openOrder = data.orders.find((order) => order._id === openId);

  const saveDelivery = async (body) => {
    const { kind, order } = delivery;
    const done = kind === 'rider'
      ? await change(order, () => api.put(`/orders/${order._id}/rider`, body), `${orderName(order)}: rider changed`)
      : await change(order, () => api.post(`/orders/${order._id}/delivery-failed`, body), `${orderName(order)}: not delivered`);
    if (done) setDelivery(null);
  };

  const confirmCancel = async (event) => {
    event.preventDefault();
    const order = cancelling;
    if (await change(order, () => api.post(`/orders/${order._id}/cancel`, { reason }), `${orderName(order)} cancelled`)) setCancelling(null);
  };

  return (
    <div className="space-y-6 md:space-y-8">
      <header>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Order <span className="text-gold">Management</span></h1>
        <p className="text-muted mt-2 text-sm">Follow orders and move each one to its next step.</p>
      </header>

      {error && (
        <div className="dx-alert-error" role="alert">
          <AlertCircle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
          <p className="flex-1 min-w-0">{error}</p>
          <button type="button" onClick={fetchOrders} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-6">
        {CARDS.map((card) => (
          <div key={card.key} className="glass p-4 md:p-6 rounded-2xl border border-white/5 flex items-center gap-4 min-w-0">
            <card.icon className={`w-6 h-6 shrink-0 ${card.color}`} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-muted text-xs font-bold break-words">{card.label}</p>
              <p className="text-2xl font-bold text-soft-white">{data.counts?.[card.key] ?? 0}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="glass rounded-2xl border border-white/5 p-4 space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
          {TABS.map(([status, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={filters.status === status}
              onClick={() => setFilter({ status })}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-bold transition-all ${filters.status === status ? 'bg-gold text-charcoal' : 'text-muted hover:text-soft-white bg-white/5'}`}
            >
              {label}{status === 'failed' && data.counts?.failed > 0 ? ` (${data.counts.failed})` : ''}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
            <input type="search" aria-label="Search by order number, name or phone" placeholder="Order number, name or phone" value={searchText} onChange={(e) => setSearchText(e.target.value)} className="dx-input !pl-10" />
          </div>
          <select aria-label="Order type" value={filters.type} onChange={(e) => setFilter({ type: e.target.value })} className="dx-input">
            <option value="">All types</option>
            <option value="delivery">Delivery</option>
            <option value="pickup">Pickup</option>
            <option value="counter">Counter</option>
          </select>
          <input type="date" aria-label="From date" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter({ from: e.target.value })} className="dx-input" />
          <input type="date" aria-label="To date" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter({ to: e.target.value })} className="dx-input" />
        </div>
      </div>

      <div className="glass rounded-3xl border border-white/5 overflow-hidden">
        <div className="dx-table-wrap">
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">Orders with their status and next steps</caption>
            <thead>
              <tr className="bg-white/5 border-b border-white/10 text-gold text-sm">
                <th scope="col" className="py-4 px-4 sm:px-6">Order</th>
                <th scope="col" className="py-4 px-4 sm:px-6">Total</th>
                <th scope="col" className="py-4 px-4 sm:px-6">Status</th>
                <th scope="col" className="py-4 px-4 sm:px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr><td colSpan="4" className="p-6"><div role="status" className="dx-skeleton h-24"><span className="sr-only">Loading orders…</span></div></td></tr>
              ) : data.orders.length === 0 ? (
                <tr><td colSpan="4" className="dx-empty">{error ? 'Orders could not be loaded.' : 'No orders match.'}</td></tr>
              ) : data.orders.map((order) => {
                const steps = (order.nextStatuses || []).filter((to) => !['CANCELLED', 'DELIVERY_FAILED'].includes(to) && !RIDER_STEPS.includes(to));
                return (
                  <tr key={order._id} className="hover:bg-white/[0.02]">
                    <td className="px-4 sm:px-6 py-5">
                      <button type="button" onClick={() => setOpenId(order._id)} className="font-bold text-soft-white hover:text-gold underline decoration-white/20 underline-offset-4 min-h-[44px]">{orderName(order)}</button>
                      <p className="text-muted text-sm break-words">{customerName(order)} · {orderType(order)}</p>
                      <p className="text-xs text-muted mt-1">{new Date(order.createdAt).toLocaleString()}</p>
                    </td>
                    <td className="px-4 sm:px-6 py-5 text-soft-white font-bold whitespace-nowrap">
                      {rupees(order.totalPrice)}
                      <p className="text-xs text-muted font-normal">{order.isPaid ? 'Paid' : order.paidAmount > 0 ? `${rupees(order.paidAmount)} paid` : 'Not paid'}</p>
                    </td>
                    <td className="px-4 sm:px-6 py-5"><span className={`dx-badge ${statusBadge(order.status)}`}>{statusLabel(order.status)}</span></td>
                    <td className="px-4 sm:px-6 py-5">
                      <div className="flex flex-wrap justify-end gap-2">
                        {steps.map((to) => (
                          <button key={to} type="button" disabled={Boolean(busyId)} onClick={() => moveTo(order, to)} className="dx-btn-ghost text-xs disabled:opacity-50">{actionLabel(order, to)}</button>
                        ))}
                        {order.mayAssignRider && (
                          <button type="button" disabled={Boolean(busyId)} onClick={() => setDelivery({ kind: 'rider', order })} className="dx-btn-ghost text-xs disabled:opacity-50">{order.status === 'DELIVERY_FAILED' ? 'Send again' : order.rider ? 'Change rider' : 'Assign rider'}</button>
                        )}
                        {order.nextStatuses?.includes('DELIVERY_FAILED') && (
                          <button type="button" disabled={Boolean(busyId)} onClick={() => setDelivery({ kind: 'failed', order })} className="dx-btn-ghost text-xs disabled:opacity-50">Not delivered</button>
                        )}
                        {order.nextStatuses?.includes('CANCELLED') && (
                          <button type="button" disabled={Boolean(busyId)} onClick={() => { setCancelling(order); setReason(''); }} className="dx-btn-danger text-xs disabled:opacity-50">Cancel</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage}>
          <label className="flex items-center gap-2 text-xs text-muted">Show
            <select value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} className="dx-input !w-auto">
              {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </Pager>
      </div>

      {openOrder && <Dialog wide title={`Order ${orderName(openOrder)}`} onClose={() => setOpenId(null)}><OrderDetails order={openOrder} onPriority={can('orders.manage') ? (priority) => setPriority(openOrder, priority) : undefined} /></Dialog>}

      {delivery?.kind === 'rider' && <RiderDialog order={delivery.order} busy={Boolean(busyId)} onSave={saveDelivery} onClose={() => setDelivery(null)} />}
      {delivery?.kind === 'failed' && <FailureDialog order={delivery.order} busy={Boolean(busyId)} onSave={saveDelivery} onClose={() => setDelivery(null)} />}

      {cancelling && (
        <Dialog title={`Cancel ${orderName(cancelling)}?`} onClose={() => setCancelling(null)}>
          <form onSubmit={confirmCancel} className="space-y-4">
            <p className="text-sm text-muted">The customer sees the reason. This cannot be undone.</p>
            {(cancelling.isPaid || cancelling.paidAmount > 0) && <p className="dx-alert-error text-sm">{cancelling.isPaid ? 'This order is paid.' : `${rupees(cancelling.paidAmount)} was paid for this order.`} Cancelling does not return the money.</p>}
            <div>
              <label htmlFor="cancel-reason" className="dx-label">Reason</label>
              <textarea id="cancel-reason" data-autofocus required minLength={3} maxLength={300} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="dx-input" />
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={() => setCancelling(null)} className="dx-btn-ghost flex-1">Keep order</button>
              <button type="submit" disabled={Boolean(busyId) || reason.trim().length < 3} className="dx-btn-danger flex-1 disabled:opacity-50">Cancel order</button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
};

export default OrderManagement;
