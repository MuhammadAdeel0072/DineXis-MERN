import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Phone, Search } from 'lucide-react';
import api, { socket } from '../services/api';
import { spaced } from '../utils/spaced';
import Dialog from '../components/Dialog';
import OrderDetails from '../components/OrderDetails';
import PaymentForm from '../components/PaymentForm';
import ReceiptButtons from '../components/ReceiptButtons';
import SaleDone from '../components/SaleDone';
import { customerName, dueOf, errorText, orderName, rupees } from '../utils/orderText';

const COLUMNS = [
  ['New', ['PENDING', 'RECEIVED']],
  ['In the kitchen', ['PREPARING', 'COOKED', 'PACKED']],
  ['Ready to collect', ['READY_FOR_DELIVERY', 'DISPATCHED']],
];
const STEPS = { RECEIVED: 'Accept', PREPARING: 'Start cooking', READY_FOR_DELIVERY: 'Mark ready' };

const waited = (order) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(order.readyAt || order.createdAt)) / 60000));
  return `${order.readyAt ? 'Ready for' : 'Ordered'} ${minutes} min${order.readyAt ? '' : ' ago'}`;
};

const Takeaway = () => {
  const [orders, setOrders] = useState(null);
  const [collected, setCollected] = useState([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [paying, setPaying] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const list = (params) => api.get('/orders', { params: { type: 'pickup', search: search.trim() || undefined, ...params } });
    return Promise.all([list({ status: 'new,kitchen,ready', limit: 100 }), list({ status: 'DELIVERED', from: today.toISOString(), limit: 20 })])
      .then(([open, past]) => { setOrders(open.data.orders); setCollected(past.data.orders); setError(''); })
      .catch((err) => setError(errorText(err, 'Takeaway orders could not be loaded. Check your connection.')));
  }, [search]);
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
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-soft-white tracking-tighter">Takeaway</h1>
        <div className="flex flex-wrap gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
            <input type="search" aria-label="Find an order" placeholder="Order number, name or phone" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input !pl-10 sm:!w-72" />
          </div>
          <Link to="/counter" className="dx-btn-primary">New order</Link>
        </div>
      </header>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {!orders ? (!error && <div role="status" className="dx-skeleton h-64"><span className="sr-only">Loading takeaway orders…</span></div>) : (
        <div className="grid lg:grid-cols-3 gap-6 items-start">
          {COLUMNS.map(([title, statuses]) => {
            const list = orders.filter((order) => statuses.includes(order.status)).reverse(); // the first to order is on top
            return (
              <section key={title} aria-label={title} className="space-y-3 min-w-0">
                <h2 className="text-lg font-bold text-soft-white">{title} <span className="text-muted font-normal">{list.length}</span></h2>
                {list.length === 0 && <p className="dx-empty glass rounded-2xl border border-white/5">Nothing here.</p>}
                {list.map((order) => (
                  <article key={order._id} aria-label={`Order ${orderName(order)}`} className="glass rounded-2xl border border-white/10 p-4 space-y-3">
                    <div className="flex justify-between gap-3">
                      <h3 className="min-w-0 font-bold text-soft-white break-words">{customerName(order)}<span className="block text-sm text-muted font-normal">{orderName(order)}, {order.source === 'counter' ? 'counter' : 'app'}</span></h3>
                      <p className="shrink-0 text-right font-bold text-gold">{rupees(order.totalPrice)}<span className="block text-sm font-normal text-muted">{order.isPaid ? 'Paid' : order.paymentStatus === 'pending' ? 'Transfer to check' : `${rupees(dueOf(order))} to pay`}</span></p>
                    </div>
                    <p className="text-sm text-soft-white break-words">{(order.orderItems || []).map((item) => `${item.qty} × ${item.name}`).join(', ')}</p>
                    <p className="flex flex-wrap gap-x-4 text-sm text-muted">{waited(order)}{order.shippingAddress?.phoneNumber && <a href={`tel:${order.shippingAddress.phoneNumber}`} className="inline-flex items-center gap-1 text-gold"><Phone className="w-3.5 h-3.5" aria-hidden="true" />{order.shippingAddress.phoneNumber}</a>}</p>
                    <div className="flex flex-wrap gap-2">
                      {order.nextStatuses.filter((next) => STEPS[next]).slice(0, 1).map((next) => <button key={next} type="button" disabled={busy} onClick={() => move(order, next)} className="dx-btn-ghost text-xs">{STEPS[next]}</button>)}
                      {!order.isPaid && order.paymentStatus !== 'pending' && <button type="button" disabled={busy} onClick={() => setPaying(order)} className="dx-btn-primary text-xs">Take payment</button>}
                      {order.isPaid && order.nextStatuses.includes('DELIVERED') && <button type="button" disabled={busy} onClick={() => move(order, 'DELIVERED', `${orderName(order)} handed over`)} className="dx-btn-primary text-xs">Hand over</button>}
                      <button type="button" onClick={() => setViewing(order)} className="dx-btn-ghost text-xs">Details</button>
                      <ReceiptButtons order={order} />
                    </div>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      )}
      {collected.length > 0 && (
        <section aria-label="Collected today" className="space-y-3">
          <h2 className="text-lg font-bold text-soft-white">Collected today</h2>
          <ul className="glass rounded-2xl border border-white/10 divide-y divide-white/5">
            {collected.map((order) => (
              <li key={order._id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-soft-white">
                <span className="min-w-0 break-words">{orderName(order)}, {customerName(order)}, {rupees(order.totalPrice)}</span>
                <span className="flex gap-2"><button type="button" onClick={() => setViewing(order)} className="dx-btn-ghost text-xs">Details</button><ReceiptButtons order={order} /></span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {paying && <Dialog title={`Payment for ${orderName(paying)}`} onClose={() => setPaying(null)}><PaymentForm bill={paying} busy={busy} onPay={pay} /></Dialog>}
      {viewing && <Dialog wide title={`Order ${orderName(viewing)}`} onClose={() => setViewing(null)}><OrderDetails order={viewing} /></Dialog>}
      {done && <SaleDone order={done.order} payment={done.payment} closeText="Done" onClose={() => setDone(null)} />}
    </div>
  );
};

export default Takeaway;
