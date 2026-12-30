import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Package, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import Dialog from '../Dialog';
import Pager from '../Pager';
import ReasonForm from '../ReasonForm';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { money, personName } from '../../utils/moneyText';
import { Item, Notice, Rows } from '../ui';
import { AddIngredient, AmountInput, Field, LoadError, Loading, StockHead } from './parts';
import { amountText, emptyAmount, fromAmount, newKey, priceOf, priceUnit, toAmount } from '../../utils/stockText';

const STATUS = { ordered: ['Waiting', 'dx-badge-gold'], part_received: ['Partly delivered', 'dx-badge-warning'], received: ['Delivered', 'dx-badge-success'], cancelled: ['Cancelled', 'dx-badge-error'] };
const WHEN = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
const lineOf = (item, amount = emptyAmount(), total = '') => ({ item: { _id: item._id, name: item.name, unit: item.unit }, amount, total });

/** One form for an order and for a delivery: a delivery also has prices. */
const LinesForm = ({ delivery, order, suppliers, ingredients, busy, onSave }) => {
  const [supplier, setSupplier] = useState(order?.supplier._id || '');
  const [lines, setLines] = useState(() => (order?.lines || []).filter((l) => l.received < l.quantity).map((l) => lineOf({ _id: l.ingredient, name: l.name, unit: l.unit }, toAmount(l.quantity - l.received, l.unit))));
  const [text, setText] = useState('');
  const [complete, setComplete] = useState(false);
  const [requestId] = useState(newKey);
  const change = (line, next) => setLines(lines.map((l) => (l === line ? { ...l, ...next } : l)));
  const low = ingredients.filter((i) => i.inUse && i.isLow && !lines.some((l) => l.item._id === i._id));
  const total = lines.reduce((sum, l) => sum + (Number(l.total) || 0), 0);
  const submit = (event) => {
    event.preventDefault();
    onSave({
      supplier, requestId,
      lines: lines.map((l) => ({ ingredient: l.item._id, quantity: fromAmount(l.amount, l.item.unit), ...(delivery && { total: Number(l.total) }) })),
      ...(delivery ? { billNumber: text, ...(order && { order: order._id, complete }) } : { note: text }),
    });
  };
  return (
    <form onSubmit={submit} className="space-y-5">
      {order ? <p className="text-sm text-soft">{order.number} from {order.supplier.name}. Enter what really arrived; remove what did not.</p> : (
        <Field id="buy-supplier" label="Supplier"><select id="buy-supplier" required value={supplier} onChange={(e) => setSupplier(e.target.value)} className="dx-input"><option value="">Choose</option>{suppliers.filter((s) => s.inUse).map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select></Field>
      )}
      <ul className="space-y-4">
        {lines.map((line) => {
          const quantity = fromAmount(line.amount, line.item.unit);
          return (
            <li key={line.item._id} aria-label={line.item.name} className="border-b border-line pb-4 space-y-2">
              <div className="flex justify-between gap-3"><span className="font-semibold text-ink break-words min-w-0">{line.item.name}</span><button type="button" onClick={() => setLines(lines.filter((l) => l !== line))} aria-label={`Remove ${line.item.name}`} className="dx-link">Remove</button></div>
              <div className={delivery ? 'grid sm:grid-cols-2 gap-3' : ''}>
                <AmountInput label={`Amount of ${line.item.name}`} unit={line.item.unit} value={line.amount} onChange={(amount) => change(line, { amount })} required />
                {delivery && <input aria-label={`Price of ${line.item.name} (Rs.)`} placeholder="Price of all of it (Rs.)" type="number" min="0" step="0.01" required value={line.total} onChange={(e) => change(line, { total: e.target.value })} className="dx-input" />}
              </div>
              {delivery && line.total !== '' && quantity > 0 && <p className="text-[13px] text-soft">{money(priceOf(Number(line.total) / quantity, line.item.unit))} {priceUnit(line.item.unit)}{ingredients.find((i) => i._id === line.item._id)?.lastPrice != null && `, last time ${money(priceOf(ingredients.find((i) => i._id === line.item._id).lastPrice, line.item.unit))}`}</p>}
            </li>
          );
        })}
      </ul>
      <AddIngredient ingredients={ingredients} chosen={lines.map((l) => l.item._id)} onAdd={(i) => setLines([...lines, lineOf(i)])} />
      {!delivery && low.length > 0 && <button type="button" onClick={() => setLines([...lines, ...low.map((i) => lineOf(i))])} className="dx-btn-ghost w-full">Add what is running low ({low.length})</button>}
      <Field id="buy-text" label={delivery ? 'Number on the bill (optional)' : 'Note for the supplier (optional)'}><input id="buy-text" maxLength={delivery ? 100 : 300} value={text} onChange={(e) => setText(e.target.value)} className="dx-input" /></Field>
      {order && <label className="flex items-center gap-3 min-h-[44px] text-sm text-ink"><input type="checkbox" checked={complete} onChange={(e) => setComplete(e.target.checked)} className="w-5 h-5" /> Nothing more is coming for this order</label>}
      {delivery && <p className="flex justify-between font-bold text-ink"><span>Total of the bill</span><span>{money(total)}</span></p>}
      <button type="submit" disabled={busy || !lines.length} className="dx-btn-primary w-full">{busy ? 'Saving…' : delivery ? 'Save delivery' : 'Save order'}</button>
    </form>
  );
};

const orderText = (order) => [`Order ${order.number}`, ...order.lines.map((l) => `- ${l.name}: ${amountText(l.quantity, l.unit)}`), order.note].filter(Boolean).join('\n');

const SendOrder = ({ order }) => {
  const text = orderText(order);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast.success('Copied'); } catch { toast.error('Select the text and copy it'); }
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-soft">Nothing was sent yet. Send this text to {order.supplier.name}{order.supplier.phone ? ` (${order.supplier.phone})` : ''}.</p>
      <pre className="whitespace-pre-wrap break-words font-sans text-ink rounded-2xl border border-line p-4 select-all">{text}</pre>
      <div className="flex flex-wrap gap-3"><button type="button" onClick={copy} className="dx-btn-ghost flex-1">Copy</button><a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="dx-btn-primary flex-1 text-center">Open WhatsApp</a></div>
    </div>
  );
};

/** Orders to suppliers and what arrived. */
const Buying = () => {
  const [orderPage, setOrderPage] = useState(1);
  const [page, setPage] = useState(1);
  const orders = useLoad(`/purchases/orders?page=${orderPage}&limit=10`, 'Orders could not be loaded.');
  const bought = useLoad(`/purchases?page=${page}&limit=10`, 'Deliveries could not be loaded.');
  const suppliers = useLoad('/suppliers');
  const stock = useLoad('/stock/ingredients');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null);
  const close = () => setOpen(null);
  const load = () => { orders.load(); bought.load(); stock.load(); suppliers.load(); };
  const saved = () => { close(); load(); };
  const ready = suppliers.data && stock.data;
  const missing = ready && (!suppliers.data.suppliers.some((s) => s.inUse) ? ['supplier', 'suppliers'] : !stock.data.ingredients.some((i) => i.inUse) ? ['ingredient', 'ingredients'] : null);
  const form = { suppliers: suppliers.data?.suppliers || [], ingredients: stock.data?.ingredients || [], busy };
  return (
    <>
      <StockHead tab="buying" title="Buying" note="An order is a list for the supplier. Stock changes when you record what arrived." actions={(
        <>
          <button type="button" disabled={!ready || Boolean(missing)} onClick={() => setOpen({ kind: 'delivery' })} className="dx-btn-ghost">Record a delivery</button>
          <button type="button" disabled={!ready || Boolean(missing)} onClick={() => setOpen({ kind: 'order' })} className="dx-btn-primary"><Plus className="w-4 h-4" aria-hidden="true" />New order</button>
        </>
      )} />
      <LoadError error={orders.error || bought.error || suppliers.error || stock.error} load={load} />
      {missing && <Notice kind="info" action={<Link to={`/stock?tab=${missing[1]}`} className="dx-btn-ghost dx-small">Go to {missing[1]}</Link>}>Add your first {missing[0]} before you buy.</Notice>}
      <div className="grid xl:grid-cols-[minmax(0,1fr)_420px] gap-5 items-start">
        {!bought.data ? !bought.error && <Loading /> : (
          <Rows fit="s" label="Deliveries" title={<h2 className="dx-h3 px-5 py-4">What arrived</h2>} cols="minmax(8rem,1fr) minmax(9rem,1.4fr) 7rem 5.5rem" head={['Supplier', 'Goods', 'Bill>', '']} empty="No deliveries yet."
            items={bought.data.purchases.map((p) => ({
              key: p._id, faded: p.cancelledAt,
              cells: [
                <span key="s"><strong className="block">{p.supplier?.name}</strong>{p.billNumber && <span className="text-[13px] text-soft">bill {p.billNumber}</span>}</span>,
                <span key="g" className="text-soft">{p.lines.map((l) => `${l.name} ${amountText(l.quantity, l.unit)} for ${money(l.total)}`).join(', ')}</span>,
                <span key="t" className={p.cancelledAt ? 'line-through' : 'font-semibold'}>{money(p.total)}</span>,
                p.cancelledAt ? <span key="b" className="dx-badge dx-badge-error">Cancelled</span> : <button key="b" type="button" onClick={() => setOpen({ kind: 'cancel', purchase: p })} aria-label={`Cancel the delivery from ${p.supplier?.name}`} className="dx-link">Cancel</button>,
              ],
              foot: <p>{new Date(p.createdAt).toLocaleString([], WHEN)}{p.by ? `, ${personName(p.by)}` : ''}{p.cancelReason ? `. ${p.cancelReason}` : ''}</p>,
            }))}>
            <Pager page={bought.data.page} pages={bought.data.pages} total={bought.data.total} onPage={setPage} />
          </Rows>
        )}
        <section aria-label="Orders" className="dx-card overflow-hidden max-xl:order-first">
          <h2 className="dx-h3 px-5 py-4">Orders</h2>
          {!orders.data ? !orders.error && <Loading /> : orders.data.orders.length === 0 ? <p className="dx-empty">No orders yet.</p> : (
            <>
              <ul className="divide-y divide-line border-t border-line">{orders.data.orders.map((o) => {
                const [label, badge] = STATUS[o.status];
                const waiting = ['ordered', 'part_received'].includes(o.status);
                return (
                  <li key={o._id} aria-label={o.number} className="px-5 py-2">
                    <Item icon={o.status === 'received' ? Check : Package} tone={o.status === 'received' ? 'success' : 'brand'} title={`${o.number} · ${o.supplier?.name || ''}`} end={<span className={`dx-badge ${badge}`}>{label}</span>}>
                      {o.lines.map((l) => `${l.name} ${amountText(l.quantity, l.unit)}${l.received ? ` (${amountText(l.received, l.unit)} came)` : ''}`).join(', ')}
                      <span className="block text-[13px]">{new Date(o.createdAt).toLocaleString([], WHEN)}{o.by ? `, ${personName(o.by)}` : ''}{o.endReason ? `. ${o.endReason}` : ''}</span>
                    </Item>
                    {waiting && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2"><button type="button" onClick={() => setOpen({ kind: 'delivery', order: o })} aria-label={`${o.number} arrived`} className="dx-btn-ghost dx-small">It arrived</button><button type="button" onClick={() => setOpen({ kind: 'send', order: o })} aria-label={`Text of ${o.number}`} className="dx-link">Send</button><button type="button" onClick={() => setOpen({ kind: 'end', order: o })} aria-label={`End ${o.number}`} className="dx-link">{o.status === 'ordered' ? 'Cancel' : 'Rest is not coming'}</button></div>}
                  </li>
                );
              })}</ul>
              <Pager page={orders.data.page} pages={orders.data.pages} total={orders.data.total} onPage={setOrderPage} />
            </>
          )}
        </section>
      </div>

      {open?.kind === 'order' && <Dialog wide title="New order" onClose={close}><LinesForm {...form} onSave={(body) => save(() => api.post('/purchases/orders', body), 'Order saved', ({ data }) => { setOpen({ kind: 'send', order: { ...data, supplier: form.suppliers.find((s) => s._id === data.supplier) } }); load(); })} /></Dialog>}
      {open?.kind === 'send' && <Dialog title={`Send ${open.order.number}`} onClose={close}><SendOrder order={open.order} /></Dialog>}
      {open?.kind === 'delivery' && <Dialog wide title="Record a delivery" onClose={close}><LinesForm delivery order={open.order} {...form} onSave={(body) => save(() => api.post('/purchases', body), 'Delivery saved', () => { setOpen({ kind: 'saved', supplier: form.suppliers.find((s) => s._id === body.supplier) }); load(); })} /></Dialog>}
      {open?.kind === 'saved' && <Dialog title="Delivery saved" onClose={close}><p className="text-ink">The stock is updated and the bill was added to what you owe {open.supplier?.name}.</p><div className="flex flex-wrap gap-3 mt-5"><button type="button" onClick={close} className="dx-btn-ghost flex-1">Pay later</button><Link to={`/stock?tab=suppliers&pay=${open.supplier?._id}`} className="dx-btn-primary flex-1 text-center">Pay now</Link></div></Dialog>}
      {open?.kind === 'cancel' && <Dialog title="Cancel this delivery?" onClose={close}><ReasonForm action="Cancel the delivery" busy={busy} onSubmit={({ reason }) => save(() => api.post(`/purchases/${open.purchase._id}/cancel`, { reason }), 'Delivery cancelled', saved)}><p className="text-sm text-soft">Its goods come out of the stock again and {money(open.purchase.total)} is no longer owed. Payments you already made stay on record.</p></ReasonForm></Dialog>}
      {open?.kind === 'end' && <Dialog title={open.order.status === 'ordered' ? `Cancel ${open.order.number}?` : `Close ${open.order.number}?`} onClose={close}><ReasonForm action={open.order.status === 'ordered' ? 'Cancel the order' : 'Close the order'} busy={busy} onSubmit={({ reason }) => save(() => api.post(`/purchases/orders/${open.order._id}/end`, { reason }), 'Saved', saved)}><p className="text-sm text-soft">Tell the supplier too: DineXis does not.</p></ReasonForm></Dialog>}
    </>
  );
};

export default Buying;
