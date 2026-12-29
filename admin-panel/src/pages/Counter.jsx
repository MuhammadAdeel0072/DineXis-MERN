import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api, { socket } from '../services/api';
import { spaced } from '../utils/spaced';
import Dialog from '../components/Dialog';
import PaymentForm from '../components/PaymentForm';
import DishPicker from '../components/DishPicker';
import CartLines from '../components/CartLines';
import SaleDone from '../components/SaleDone';
import ReceiptButtons from '../components/ReceiptButtons';
import { useQuote } from '../hooks/useQuote';
import { newId, toItems, addLine, changeLine } from '../utils/cartLines';
import { differs } from '../utils/billMath';
import { accountName } from '../utils/moneyText';
import { errorText, orderName, orderType, customerName, dueOf, rupees, statusLabel, statusBadge } from '../utils/orderText';

const EMPTY = { orderType: 'pickup', tableLabel: '', customerName: '', phone: '', specialInstructions: '' };

const Counter = () => {
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');
  const [tables, setTables] = useState([]);
  const [cart, setCart] = useState([]);
  const [details, setDetails] = useState(EMPTY);
  const [paying, setPaying] = useState(null); // 'new' or an order
  const [done, setDone] = useState(null); // { order, payment }
  const [waiting, setWaiting] = useState([]);
  const [hasShift, setHasShift] = useState(true);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(newId()); // one per sale, so a retry cannot sell twice
  const { quote, quoteError } = useQuote(cart); // the server works out every price

  const load = useCallback(async () => {
    try {
      const [menu, orders, shift, seating] = await Promise.all([
        api.get('/products'), api.get('/orders', { params: { type: 'collect', status: 'new,kitchen,ready', limit: 50 } }), api.get('/shifts/current'), api.get('/tables'),
      ]);
      setProducts(Array.isArray(menu.data) ? menu.data : menu.data.products || []);
      setWaiting(orders.data.orders);
      setTables(seating.data.tables.filter((t) => t.inUse));
      setHasShift(Boolean(shift.data.shift));
      setError('');
    } catch (err) {
      setError(errorText(err, 'The counter could not be loaded. Check your connection.'));
    }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    const live = spaced(load);
    socket.on('orderUpdate', live);
    return () => { clearInterval(timer); live.stop(); socket.off('orderUpdate', live); };
  }, [load]);

  // A changed order is a different sale.
  const setLines = (edit) => { requestId.current = newId(); setCart(edit); };

  const act = async (work) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toast.error(errorText(err, 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
      load();
    }
  };

  const sell = (payment) => act(async () => {
    const { data } = await api.post('/pos/orders', { ...details, orderItems: toItems(cart), payment, requestId: requestId.current });
    setLines([]);
    setDetails(EMPTY);
    setPaying(null);
    setDone(data);
  });
  const pay = (order, payment) => act(async () => {
    const { data } = await api.post(`/pos/orders/${order._id}/pay`, payment);
    setPaying(null);
    setDone(data);
  });
  const handOver = (order) => act(async () => {
    await api.put(`/orders/${order._id}/status`, { status: 'DELIVERED' });
    toast.success(`${orderName(order)} handed over`);
  });

  const needsTable = details.orderType === 'dine-in' && !details.tableLabel.trim();
  const table = tables.find((t) => t.number === details.tableLabel);
  const ready = cart.length > 0 && quote && !needsTable && !busy;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl sm:text-3xl font-serif font-black text-soft-white tracking-tighter">Counter</h1>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {!hasShift && <p role="status" className="px-5 py-4 rounded-2xl border border-gold/30 bg-gold/10 text-sm text-soft-white">You have no open cash shift, so you cannot take cash. <Link to="/shifts" className="text-gold font-bold underline">Open a shift</Link></p>}

      <div className="grid lg:grid-cols-[1fr_24rem] gap-6 items-start">
        <DishPicker products={products} failed={Boolean(error)} onAdd={(line) => setLines((old) => addLine(old, line))} />

        <section aria-label="This order" className="glass rounded-3xl border border-white/10 p-5 space-y-4 lg:sticky lg:top-0">
          <div className="flex gap-2" role="group" aria-label="Order type">
            {[['pickup', 'Takeaway'], ['dine-in', 'Dine-in']].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={details.orderType === id} onClick={() => setDetails({ ...details, orderType: id })} className={`flex-1 min-h-[44px] rounded-xl text-sm font-bold border ${details.orderType === id ? 'bg-gold text-charcoal border-gold' : 'text-soft-white border-white/10'}`}>{label}</button>
            ))}
          </div>
          {details.orderType === 'dine-in' && (
            <div><label htmlFor="pos-table" className="dx-label">Table</label>
              {tables.length > 0 ? (
                <select id="pos-table" value={details.tableLabel} onChange={(e) => setDetails({ ...details, tableLabel: e.target.value })} className="dx-input">
                  <option value="">Choose a table</option>
                  {tables.map((t) => <option key={t._id} value={t.number}>{t.number}{t.state === 'free' ? '' : `, ${t.state}`}</option>)}
                </select>
              ) : <input id="pos-table" maxLength={30} value={details.tableLabel} onChange={(e) => setDetails({ ...details, tableLabel: e.target.value })} className="dx-input" />}
              {table?.bills.some((bill) => !bill.isPaid) && <p className="mt-2 text-sm text-muted">Pay later adds these dishes to the open bill of this table.</p>}</div>
          )}
          <CartLines cart={cart} quote={quote} onChange={(key, fields) => setLines((old) => changeLine(old, key, fields))} />
          <details>
            <summary className="text-sm text-muted cursor-pointer min-h-[44px] flex items-center">Guest name, phone and note (optional)</summary>
            <div className="space-y-3">
              <input aria-label="Guest name" placeholder="Name" maxLength={100} value={details.customerName} onChange={(e) => setDetails({ ...details, customerName: e.target.value })} className="dx-input" />
              <input aria-label="Guest phone" placeholder="Phone" type="tel" maxLength={30} value={details.phone} onChange={(e) => setDetails({ ...details, phone: e.target.value })} className="dx-input" />
              <textarea aria-label="Note for the kitchen" placeholder="Note for the kitchen" rows={2} maxLength={500} value={details.specialInstructions} onChange={(e) => setDetails({ ...details, specialInstructions: e.target.value })} className="dx-input" />
            </div>
          </details>
          {quoteError && <p role="alert" className="text-sm text-error">{quoteError}</p>}
          {quote && quote.taxPrice > 0 && <p className="flex justify-between text-sm text-muted"><span>Tax</span><span>{rupees(quote.taxPrice)}</span></p>}
          <p className="flex justify-between text-xl font-bold text-soft-white"><span>Total</span><span className="text-gold">{cart.length ? (quote ? rupees(quote.totalPrice) : '…') : rupees(0)}</span></p>
          {quote && differs(quote) && <ul className="text-sm text-muted">{Object.keys(quote.totals).filter((way) => quote.totals[way] !== quote.totalPrice).map((way) => <li key={way} className="flex justify-between"><span>If paid by {accountName(way)}</span><span>{rupees(quote.totals[way])}</span></li>)}</ul>}
          {needsTable && cart.length > 0 && <p className="text-sm text-muted">Enter the table first.</p>}
          <div className="flex gap-3">
            <button type="button" disabled={!ready} onClick={() => sell()} className="dx-btn-ghost flex-1 disabled:opacity-40">Pay later</button>
            <button type="button" disabled={!ready} onClick={() => setPaying('new')} className="dx-btn-primary flex-1 disabled:opacity-40">Pay now</button>
          </div>
        </section>
      </div>

      <section aria-labelledby="pos-waiting" className="space-y-3">
        <h2 id="pos-waiting" className="text-xl font-bold text-soft-white">To pay or collect</h2>
        {waiting.length === 0 ? <p className="dx-empty glass rounded-2xl border border-white/5">No counter or pickup orders are waiting.</p> : (
          <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {waiting.map((order) => (
              <li key={order._id} className="glass rounded-2xl border border-white/10 p-4 space-y-3">
                <div className="flex justify-between gap-3">
                  <p className="font-bold text-soft-white break-words min-w-0">{orderName(order)} · {customerName(order)}<span className="block text-sm text-muted font-normal">{orderType(order)}</span></p>
                  <p className="font-bold text-gold shrink-0">{rupees(order.totalPrice)}</p>
                </div>
                <p className="flex flex-wrap gap-2"><span className={`dx-badge ${statusBadge(order.status)}`}>{statusLabel(order.status)}</span><span className={`dx-badge ${order.isPaid ? 'dx-badge-success' : 'dx-badge-warning'}`}>{order.isPaid ? 'Paid' : order.paymentStatus === 'pending' ? 'Transfer to check' : order.paidAmount > 0 ? `${rupees(dueOf(order))} to pay` : 'Not paid'}</span></p>
                <div className="flex flex-wrap gap-2">
                  {!order.isPaid && <button type="button" disabled={busy} onClick={() => setPaying(order)} className="dx-btn-primary text-xs">Take payment</button>}
                  {order.isPaid && order.nextStatuses.includes('DELIVERED') && <button type="button" disabled={busy} onClick={() => handOver(order)} className="dx-btn-primary text-xs">Hand over</button>}
                  <ReceiptButtons order={order} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {paying && (paying !== 'new' || quote) && (
        <Dialog title={paying === 'new' ? 'Take payment' : `Payment for ${orderName(paying)}`} onClose={() => setPaying(null)}>
          <PaymentForm bill={paying === 'new' ? quote : paying} busy={busy} onPay={(payment) => (paying === 'new' ? sell(payment) : pay(paying, payment))} />
        </Dialog>
      )}
      {done && <SaleDone order={done.order} payment={done.payment} onClose={() => setDone(null)} />}
    </div>
  );
};

export default Counter;
