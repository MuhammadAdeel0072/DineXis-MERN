import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api, { socket } from '../services/api';
import { spaced } from '../utils/spaced';
import Dialog from '../components/Dialog';
import PaymentForm from '../components/PaymentForm';
import PageTitle from '../components/PageTitle';
import { Chips, Notice } from '../components/ui';
import DishPicker from '../components/DishPicker';
import CartLines from '../components/CartLines';
import SaleDone from '../components/SaleDone';
import ReceiptButtons from '../components/ReceiptButtons';
import { useQuote } from '../hooks/useQuote';
import { newId, toItems, addLine, changeLine } from '../utils/cartLines';
import { differs } from '../utils/billMath';
import { accountName } from '../utils/moneyText';
import { errorText, orderName, orderType, customerName, dueOf, rupees, statusLabel, statusBadge, timeText } from '../utils/orderText';
import { useNewest } from '../hooks/useNewest';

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
  const [shift, setShift] = useState(undefined); // null: none is open
  const [busy, setBusy] = useState(false);
  const requestId = useRef(newId()); // one per sale, so a retry cannot sell twice
  const { quote, quoteError } = useQuote(cart); // the server works out every price

  const newest = useNewest();
  const load = useCallback(async () => {
    const isNewest = newest();
    try {
      const [menu, orders, drawer, seating] = await Promise.all([
        api.get('/products'), api.get('/orders', { params: { type: 'collect', status: 'new,kitchen,ready', limit: 50 } }), api.get('/shifts/current'), api.get('/tables'),
      ]);
      if (!isNewest()) return;
      setProducts(Array.isArray(menu.data) ? menu.data : menu.data.products || []);
      setWaiting(orders.data.orders);
      setTables(seating.data.tables.filter((t) => t.inUse));
      setShift(drawer.data.shift);
      setError('');
    } catch (err) {
      if (isNewest()) setError(errorText(err, 'The counter could not be loaded. Check your connection.'));
    }
  }, [newest]);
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
      <PageTitle title="Counter" actions={<Link to="/shifts" className="dx-btn-ghost">Cash shift</Link>}>{shift ? `Your shift is open since ${timeText(shift.openedAt)} with ${rupees(shift.openingFloat)}` : 'Take orders and payments'}</PageTitle>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {shift === null && <Notice kind="warning" title="You have no open cash shift, so you cannot take cash." action={<Link to="/shifts" className="dx-btn-ghost dx-small">Open a shift</Link>} />}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,400px)] gap-6 items-start">
        <DishPicker products={products} failed={Boolean(error)} onAdd={(line) => setLines((old) => addLine(old, line))} />

        <section aria-label="This order" className="dx-card p-5 space-y-4 shadow-[0_10px_28px_rgba(107,66,26,0.09)] lg:sticky lg:top-4">
          <h2 className="dx-h3">This order</h2>
          <Chips label="Order type" options={[['pickup', 'Takeaway'], ['dine-in', 'Dine-in']]} value={details.orderType} onChange={(orderType) => setDetails({ ...details, orderType })} />
          {details.orderType === 'dine-in' && (
            <div><label htmlFor="pos-table" className="dx-label">Table</label>
              {tables.length > 0 ? (
                <select id="pos-table" value={details.tableLabel} onChange={(e) => setDetails({ ...details, tableLabel: e.target.value })} className="dx-input">
                  <option value="">Choose a table</option>
                  {tables.map((t) => <option key={t._id} value={t.number}>{t.number}{t.state === 'free' ? '' : `, ${t.state}`}</option>)}
                </select>
              ) : <input id="pos-table" maxLength={30} value={details.tableLabel} onChange={(e) => setDetails({ ...details, tableLabel: e.target.value })} className="dx-input" />}
              {table?.bills.some((bill) => !bill.isPaid) && <p className="mt-2 text-sm text-soft">Pay later adds these dishes to the open bill of this table.</p>}</div>
          )}
          <CartLines cart={cart} quote={quote} onChange={(key, fields) => setLines((old) => changeLine(old, key, fields))} />
          <details>
            <summary className="text-sm text-soft cursor-pointer min-h-[44px] flex items-center">Guest name, phone and note (optional)</summary>
            <div className="space-y-3">
              <input aria-label="Guest name" placeholder="Name" maxLength={100} value={details.customerName} onChange={(e) => setDetails({ ...details, customerName: e.target.value })} className="dx-input" />
              <input aria-label="Guest phone" placeholder="Phone" type="tel" maxLength={30} value={details.phone} onChange={(e) => setDetails({ ...details, phone: e.target.value })} className="dx-input" />
              <textarea aria-label="Note for the kitchen" placeholder="Note for the kitchen" rows={2} maxLength={500} value={details.specialInstructions} onChange={(e) => setDetails({ ...details, specialInstructions: e.target.value })} className="dx-input" />
            </div>
          </details>
          {quoteError && <p role="alert" className="text-sm text-danger">{quoteError}</p>}
          {quote && quote.taxPrice > 0 && <p className="flex justify-between text-sm text-soft"><span>Tax</span><span>{rupees(quote.taxPrice)}</span></p>}
          <p className="flex justify-between items-baseline font-bold"><span>Total</span><span className="dx-h2">{cart.length ? (quote ? rupees(quote.totalPrice) : '…') : rupees(0)}</span></p>
          {quote && differs(quote) && <ul className="text-sm text-soft">{Object.keys(quote.totals).filter((way) => quote.totals[way] !== quote.totalPrice).map((way) => <li key={way} className="flex justify-between"><span>If paid by {accountName(way)}</span><span>{rupees(quote.totals[way])}</span></li>)}</ul>}
          {needsTable && cart.length > 0 && <p className="text-sm text-soft">Enter the table first.</p>}
          <div className="flex gap-3">
            <button type="button" disabled={!ready} onClick={() => sell()} className="dx-btn-ghost !min-h-14 flex-1">Pay later</button>
            <button type="button" disabled={!ready} onClick={() => setPaying('new')} className="dx-btn-primary !min-h-14 flex-1">Pay now</button>
          </div>
        </section>
      </div>

      <section aria-labelledby="pos-waiting" className="space-y-3">
        <h2 id="pos-waiting" className="dx-h2">To pay or collect</h2>
        {waiting.length === 0 ? <p className="dx-empty dx-card">No counter or pickup orders are waiting.</p> : (
          <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {waiting.map((order) => (
              <li key={order._id} className="dx-card p-4 space-y-3">
                <div className="flex justify-between gap-3">
                  <p className="font-bold text-ink break-words min-w-0">{orderName(order)} · {customerName(order)}<span className="block text-sm text-soft font-normal">{orderType(order)}</span></p>
                  <p className="font-bold text-rust shrink-0">{rupees(order.totalPrice)}</p>
                </div>
                <p className="flex flex-wrap gap-2"><span className={`dx-badge ${statusBadge(order.status)}`}>{statusLabel(order.status)}</span><span className={`dx-badge ${order.isPaid ? 'dx-badge-success' : 'dx-badge-warning'}`}>{order.isPaid ? 'Paid' : order.paymentStatus === 'pending' ? 'Transfer to check' : order.paidAmount > 0 ? `${rupees(dueOf(order))} to pay` : 'Not paid'}</span></p>
                <div className="flex flex-wrap gap-2">
                  {!order.isPaid && <button type="button" disabled={busy} onClick={() => setPaying(order)} className="dx-btn-primary dx-small">Take payment</button>}
                  {order.isPaid && order.nextStatuses.includes('DELIVERED') && <button type="button" disabled={busy} onClick={() => handOver(order)} className="dx-btn-primary dx-small">Hand over</button>}
                  <ReceiptButtons order={order} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {paying && (paying !== 'new' || quote) && (
        <Dialog title={paying === 'new' ? 'Take payment' : `Payment for ${orderName(paying)}`} page onClose={() => setPaying(null)}>
          <PaymentForm bill={paying === 'new' ? quote : paying} busy={busy} onPay={(payment) => (paying === 'new' ? sell(payment) : pay(paying, payment))} />
        </Dialog>
      )}
      {done && <SaleDone order={done.order} payment={done.payment} onClose={() => setDone(null)} />}
    </div>
  );
};

export default Counter;
