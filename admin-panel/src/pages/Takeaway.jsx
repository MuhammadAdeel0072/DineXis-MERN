import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Phone, Plus, Search } from 'lucide-react';
import api, { socket } from '../services/api';
import { spaced } from '../utils/spaced';
import Dialog from '../components/Dialog';
import OrderCard, { Column } from '../components/OrderCard';
import PageTitle from '../components/PageTitle';
import PaymentForm from '../components/PaymentForm';
import ReceiptButtons from '../components/ReceiptButtons';
import SaleDone from '../components/SaleDone';
import { errorText, orderName, timeText } from '../utils/orderText';
import { useNewest } from '../hooks/useNewest';

const COLUMNS = [
  ['New', ['PENDING', 'RECEIVED'], 'var(--color-info)'],
  ['Cooking', ['PREPARING', 'COOKED', 'PACKED'], 'var(--color-brand)'],
  ['Ready to collect', ['READY_FOR_DELIVERY', 'DISPATCHED'], 'var(--color-gold)'],
];
const STEPS = { RECEIVED: 'Accept', PREPARING: 'Send to kitchen', READY_FOR_DELIVERY: 'Mark ready' };

const Takeaway = () => {
  const [orders, setOrders] = useState(null);
  const [collected, setCollected] = useState({ orders: [], total: 0 });
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [paying, setPaying] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);

  const newest = useNewest();
  const load = useCallback(() => {
    const isNewest = newest();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const list = (params) => api.get('/orders', { params: { type: 'pickup', search: search.trim() || undefined, ...params } });
    return Promise.all([list({ status: 'new,kitchen,ready', limit: 100 }), list({ status: 'DELIVERED', from: today.toISOString(), limit: 20 })])
      .then(([open, past]) => { if (!isNewest()) return; setOrders(open.data.orders); setCollected(past.data); setError(''); })
      .catch((err) => { if (isNewest()) setError(errorText(err, 'Takeaway orders could not be loaded. Check your connection.')); });
  }, [search, newest]);
  useEffect(() => {
    const first = setTimeout(load, search ? 250 : 0);
    const timer = setInterval(load, 30000);
    const live = spaced(load);
    socket.on('orderUpdate', live);
    return () => { clearTimeout(first); clearInterval(timer); live.stop(); socket.off('orderUpdate', live); };
  }, [load, search]);

  const act = async (work, message) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      if (message) toast.success(message);
    } catch (err) {
      toast.error(errorText(err, 'Could not save. Please try again.'));
    } finally {
      await load();
      setBusy(false);
    }
  };
  const move = (order, status, message) => act(() => api.put(`/orders/${order._id}/status`, { status }), message);
  const pay = (payment) => act(async () => {
    const { data } = await api.post(`/pos/orders/${paying._id}/pay`, payment);
    setPaying(null);
    setDone(data);
  });

  return (
    <div className="space-y-6">
      <PageTitle title="Takeaway" actions={<Link to="/counter" className="dx-btn-primary"><Plus className="w-5 h-5" aria-hidden="true" />New order</Link>}>Pickup orders from the counter and the app</PageTitle>
      <div className="relative sm:max-w-sm">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-soft" aria-hidden="true" />
        <input type="search" aria-label="Find an order" placeholder="Order number, name or phone" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input !pl-11" />
      </div>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {!orders ? (!error && <div role="status" className="dx-skeleton h-64"><span className="sr-only">Loading takeaway orders…</span></div>) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {COLUMNS.map(([title, statuses, colour]) => {
            const list = orders.filter((order) => statuses.includes(order.status)).reverse(); // the first to order is on top
            return (
              <Column key={title} title={title} count={list.length} colour={colour}>
                {list.map((order) => (
                  <OrderCard key={order._id} order={order}>
                    {order.shippingAddress?.phoneNumber && <a href={`tel:${order.shippingAddress.phoneNumber}`} className="dx-link !text-sm"><Phone className="w-4 h-4" aria-hidden="true" />{order.shippingAddress.phoneNumber}</a>}
                    <div className="flex flex-wrap gap-2">
                      {order.nextStatuses.filter((next) => STEPS[next]).slice(0, 1).map((next) => <button key={next} type="button" disabled={busy} onClick={() => move(order, next)} className="dx-btn-ghost w-full">{STEPS[next]}</button>)}
                      {!order.isPaid && order.paymentStatus !== 'pending' && <button type="button" disabled={busy} onClick={() => setPaying(order)} className="dx-btn-ghost w-full">Take payment</button>}
                      {order.isPaid && order.nextStatuses.includes('DELIVERED') && <button type="button" disabled={busy} onClick={() => move(order, 'DELIVERED', `${orderName(order)} handed over`)} className="dx-btn-primary w-full">Hand over</button>}
                      <ReceiptButtons order={order} />
                    </div>
                  </OrderCard>
                ))}
              </Column>
            );
          })}
          <Column title="Collected today" count={collected.total} colour="var(--color-ok)">
            {collected.orders.map((order) => <OrderCard key={order._id} order={order} badge={timeText(order.deliveredAt || order.updatedAt)}><div className="flex gap-2"><ReceiptButtons order={order} /></div></OrderCard>)}
          </Column>
        </div>
      )}
      {paying && <Dialog title={`Payment for ${orderName(paying)}`} page onClose={() => setPaying(null)}><PaymentForm bill={paying} busy={busy} onPay={pay} /></Dialog>}
      {done && <SaleDone order={done.order} payment={done.payment} closeText="Done" onClose={() => setDone(null)} />}
    </div>
  );
};

export default Takeaway;
