import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search, Minus, Plus, Trash2 } from 'lucide-react';
import api, { socket } from '../services/api';
import Dialog from '../components/Dialog';
import PaymentForm from '../components/PaymentForm';
import { errorText, orderName, orderType, customerName, dueOf, rupees, statusLabel, statusBadge, openReceipt } from '../utils/orderText';

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const EMPTY = { orderType: 'pickup', tableLabel: '', customerName: '', phone: '', specialInstructions: '' };
const toItems = (cart) => cart.map(({ product, variantName, qty, notes }) => ({ product: product._id, variantName, qty, notes }));
const soldOut = (product) => product.isAvailable === false || (product.trackStock && product.countInStock <= 0);

const Counter = () => {
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [cart, setCart] = useState([]);
  const [details, setDetails] = useState(EMPTY);
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const [picking, setPicking] = useState(null); // a dish with sizes
  const [paying, setPaying] = useState(null); // 'new' or an order
  const [done, setDone] = useState(null); // { order, payment }
  const [waiting, setWaiting] = useState([]);
  const [hasShift, setHasShift] = useState(true);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(newId()); // one per sale, so a retry cannot sell twice

  const load = useCallback(async () => {
    try {
      const [menu, orders, shift] = await Promise.all([
        api.get('/products'), api.get('/orders', { params: { type: 'collect', status: 'new,kitchen,ready', limit: 50 } }), api.get('/shifts/current'),
      ]);
      setProducts(Array.isArray(menu.data) ? menu.data : menu.data.products || []);
      setWaiting(orders.data.orders);
      setHasShift(Boolean(shift.data.shift));
      setError('');
    } catch (err) {
      setError(errorText(err, 'The counter could not be loaded. Check your connection.'));
    }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    socket.on('orderUpdate', load);
    return () => { clearInterval(timer); socket.off('orderUpdate', load); };
  }, [load]);

  // The server works out every price, with deals and tax.
  useEffect(() => {
    setQuote(null);
    setQuoteError('');
    requestId.current = newId(); // a changed order is a different sale
    if (!cart.length) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      api.post('/pos/quote', { orderItems: toItems(cart) })
        .then((res) => { if (current) setQuote(res.data); })
        .catch((err) => { if (current) setQuoteError(errorText(err, 'The total could not be worked out. Check your connection.')); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [cart]);

  const add = (product, variantName) => {
    setPicking(null);
    setCart((old) => {
      const same = old.find((line) => line.product._id === product._id && line.variantName === variantName && !line.notes);
      if (same) return old.map((line) => (line === same ? { ...line, qty: line.qty + 1 } : line));
      return [...old, { key: newId(), product, variantName, qty: 1, notes: '' }];
    });
  };
  const change = (key, fields) => setCart((old) => old.map((line) => (line.key === key ? { ...line, ...fields } : line)).filter((line) => line.qty > 0));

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
    requestId.current = newId();
    setCart([]);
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
  const print = (order) => openReceipt(api, order)
    .then((opened) => { if (!opened) toast.error('Allow pop-ups to open the receipt'); })
    .catch((err) => toast.error(errorText(err, 'The receipt could not be opened')));

  const categories = [...new Set((products || []).map((p) => p.category))].sort();
  const shown = (products || []).filter((p) => (!category || p.category === category) && p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const needsTable = details.orderType === 'dine-in' && !details.tableLabel.trim();
  const ready = cart.length > 0 && quote && !needsTable && !busy;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl sm:text-3xl font-serif font-black text-soft-white tracking-tighter">Counter</h1>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {!hasShift && <p role="status" className="px-5 py-4 rounded-2xl border border-gold/30 bg-gold/10 text-sm text-soft-white">You have no open cash shift, so you cannot take cash. <Link to="/shifts" className="text-gold font-bold underline">Open a shift</Link></p>}

      <div className="grid lg:grid-cols-[1fr_24rem] gap-6 items-start">
        <section aria-label="Menu" className="space-y-4 min-w-0">
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[12rem]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
              <input type="search" aria-label="Search dishes" placeholder="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input !pl-10" />
            </div>
            <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="dx-input !w-auto">
              <option value="">All categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          {!products ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading menu…</span></div>) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {shown.length === 0 && <p className="dx-empty col-span-full">No dishes match.</p>}
              {shown.map((p) => (
                <button key={p._id} type="button" disabled={soldOut(p)} onClick={() => (p.variants?.length ? setPicking(p) : add(p))} className="glass rounded-2xl border border-white/10 p-4 text-left min-h-[88px] hover:border-gold/40 disabled:opacity-40 disabled:cursor-not-allowed">
                  <span className="block font-bold text-soft-white break-words">{p.name}</span>
                  <span className="block text-sm text-gold">{soldOut(p) ? 'Sold out' : p.variants?.length ? 'Choose a size' : rupees(p.price)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section aria-label="This order" className="glass rounded-3xl border border-white/10 p-5 space-y-4 lg:sticky lg:top-0">
          <div className="flex gap-2" role="group" aria-label="Order type">
            {[['pickup', 'Takeaway'], ['dine-in', 'Dine-in']].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={details.orderType === id} onClick={() => setDetails({ ...details, orderType: id })} className={`flex-1 min-h-[44px] rounded-xl text-sm font-bold border ${details.orderType === id ? 'bg-gold text-charcoal border-gold' : 'text-soft-white border-white/10'}`}>{label}</button>
            ))}
          </div>
          {details.orderType === 'dine-in' && (
            <div><label htmlFor="pos-table" className="dx-label">Table</label>
              <input id="pos-table" maxLength={30} value={details.tableLabel} onChange={(e) => setDetails({ ...details, tableLabel: e.target.value })} className="dx-input" /></div>
          )}
          {cart.length === 0 ? <p className="dx-empty">Tap a dish to add it.</p> : (
            <ul className="divide-y divide-white/5 max-h-[40dvh] overflow-y-auto">
              {cart.map((line, i) => (
                <li key={line.key} className="py-3 space-y-2">
                  <div className="flex justify-between gap-3">
                    <p className="text-soft-white font-semibold break-words min-w-0">{line.product.name}{line.variantName ? ` (${line.variantName})` : ''}</p>
                    <p className="text-soft-white shrink-0">{quote?.items[i] ? rupees(quote.items[i].price * line.qty) : '…'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label={line.qty === 1 ? `Remove ${line.product.name}` : `One less ${line.product.name}`} onClick={() => change(line.key, { qty: line.qty - 1 })} className="dx-btn-ghost !p-0 w-11 h-11">{line.qty === 1 ? <Trash2 className="w-4 h-4" aria-hidden="true" /> : <Minus className="w-4 h-4" aria-hidden="true" />}</button>
                    <span className="w-8 text-center font-bold text-soft-white" aria-live="polite">{line.qty}</span>
                    <button type="button" aria-label={`One more ${line.product.name}`} onClick={() => change(line.key, { qty: line.qty + 1 })} className="dx-btn-ghost !p-0 w-11 h-11"><Plus className="w-4 h-4" aria-hidden="true" /></button>
                    <input aria-label={`Note for ${line.product.name}`} placeholder="Note" maxLength={300} value={line.notes} onChange={(e) => change(line.key, { notes: e.target.value })} className="dx-input flex-1 min-w-0" />
                  </div>
                </li>
              ))}
            </ul>
          )}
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
                  <button type="button" onClick={() => print(order)} className="dx-btn-ghost text-xs">{order.isPaid ? 'Receipt' : 'Bill'}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {picking && (
        <Dialog title={`${picking.name}: which size?`} onClose={() => setPicking(null)}>
          <div className="grid gap-3">
            {picking.variants.map((v) => <button key={v.name} type="button" onClick={() => add(picking, v.name)} className="dx-btn-ghost justify-between">{v.name}<span className="text-gold">{rupees(v.price)}</span></button>)}
          </div>
        </Dialog>
      )}
      {paying && (
        <Dialog title={paying === 'new' ? 'Take payment' : `Payment for ${orderName(paying)}`} onClose={() => setPaying(null)}>
          <PaymentForm total={paying === 'new' ? quote?.totalPrice ?? 0 : dueOf(paying)} busy={busy} onPay={(payment) => (paying === 'new' ? sell(payment) : pay(paying, payment))} />
        </Dialog>
      )}
      {done && (
        <Dialog title={`Order ${orderName(done.order)}`} onClose={() => setDone(null)}>
          <div className="space-y-4 text-center">
            {done.payment?.change > 0 && <p className="text-2xl font-bold text-gold">Give back {rupees(done.payment.change)}</p>}
            <p className="text-soft-white">{done.order.isPaid ? `Paid. Receipt ${done.order.receiptNumber}.` : done.order.paymentStatus === 'pending' ? `Sent to the kitchen. ${done.order.paidAmount > 0 ? `${rupees(done.order.paidAmount)} is paid. ` : ''}Check the transfer under Payments before handing over.` : 'Sent to the kitchen. Not paid yet.'}</p>
            <div className="flex gap-3">
              <button type="button" onClick={() => print(done.order)} className="dx-btn-ghost flex-1">{done.order.isPaid ? 'Open receipt' : 'Open bill'}</button>
              <button type="button" data-autofocus onClick={() => setDone(null)} className="dx-btn-primary flex-1">Next order</button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
};

export default Counter;
