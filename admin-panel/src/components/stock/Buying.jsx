import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../services/api';
import Dialog from '../Dialog';
import Pager from '../Pager';
import ReasonForm from '../ReasonForm';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { money, personName } from '../../utils/moneyText';
import { AddIngredient, AmountInput, Field, LoadError, Loading } from './parts';
import { amountText, emptyAmount, fromAmount, newKey, priceOf, priceUnit, toAmount } from '../../utils/stockText';

const STATUS = { ordered: ['Waiting', 'dx-badge-gold'], part_received: ['Partly delivered', 'dx-badge-warning'], received: ['Delivered', 'dx-badge-success'], cancelled: ['Cancelled', 'dx-badge-error'] };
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
      {order ? <p className="text-sm text-muted">{order.number} from {order.supplier.name}. Enter what really arrived; remove what did not.</p> : (
        <Field id="buy-supplier" label="Supplier"><select id="buy-supplier" required value={supplier} onChange={(e) => setSupplier(e.target.value)} className="dx-input"><option value="">Choose</option>{suppliers.filter((s) => s.inUse).map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select></Field>
      )}
      <ul className="space-y-4">
        {lines.map((line) => {
          const quantity = fromAmount(line.amount, line.item.unit);
          return (
            <li key={line.item._id} aria-label={line.item.name} className="border-b border-white/5 pb-4 space-y-2">
              <div className="flex justify-between gap-3"><span className="font-semibold text-soft-white break-words min-w-0">{line.item.name}</span><button type="button" onClick={() => setLines(lines.filter((l) => l !== line))} aria-label={`Remove ${line.item.name}`} className="text-xs text-muted underline min-h-[24px]">Remove</button></div>
              <div className={delivery ? 'grid sm:grid-cols-2 gap-3' : ''}>
                <AmountInput label={`Amount of ${line.item.name}`} unit={line.item.unit} value={line.amount} onChange={(amount) => change(line, { amount })} required />
                {delivery && <input aria-label={`Price of ${line.item.name} (Rs.)`} placeholder="Price of all of it (Rs.)" type="number" min="0" step="0.01" required value={line.total} onChange={(e) => change(line, { total: e.target.value })} className="dx-input" />}
              </div>
              {delivery && line.total !== '' && quantity > 0 && <p className="text-xs text-muted">{money(priceOf(Number(line.total) / quantity, line.item.unit))} {priceUnit(line.item.unit)}{ingredients.find((i) => i._id === line.item._id)?.lastPrice != null && `, last time ${money(priceOf(ingredients.find((i) => i._id === line.item._id).lastPrice, line.item.unit))}`}</p>}
            </li>
          );
        })}
      </ul>
      <AddIngredient ingredients={ingredients} chosen={lines.map((l) => l.item._id)} onAdd={(i) => setLines([...lines, lineOf(i)])} />
      {!delivery && low.length > 0 && <button type="button" onClick={() => setLines([...lines, ...low.map((i) => lineOf(i))])} className="dx-btn-ghost w-full">Add what is running low ({low.length})</button>}
      <Field id="buy-text" label={delivery ? 'Number on the bill (optional)' : 'Note for the supplier (optional)'}><input id="buy-text" maxLength={delivery ? 100 : 300} value={text} onChange={(e) => setText(e.target.value)} className="dx-input" /></Field>
      {order && <label className="flex items-center gap-3 min-h-[44px] text-sm text-soft-white"><input type="checkbox" checked={complete} onChange={(e) => setComplete(e.target.checked)} className="w-5 h-5 accent-[#d4af37]" /> Nothing more is coming for this order</label>}
      {delivery && <p className="flex justify-between font-bold text-soft-white"><span>Total of the bill</span><span>{money(total)}</span></p>}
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
      <p className="text-sm text-muted">Nothing was sent yet. Send this text to {order.supplier.name}{order.supplier.phone ? ` (${order.supplier.phone})` : ''}.</p>
      <pre className="whitespace-pre-wrap break-words font-sans text-soft-white rounded-2xl border border-white/10 p-4 select-all">{text}</pre>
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-muted text-sm max-w-prose">An order is only a list for the supplier. Stock and costs change when you record what arrived.</p>
        <div className="flex flex-wrap gap-2"><button type="button" disabled={!ready || Boolean(missing)} onClick={() => setOpen({ kind: 'order' })} className="dx-btn-ghost">New order</button><button type="button" disabled={!ready || Boolean(missing)} onClick={() => setOpen({ kind: 'delivery' })} className="dx-btn-primary">Record a delivery</button></div>
      </div>
      <LoadError error={orders.error || bought.error || suppliers.error || stock.error} load={load} />
      {missing && <p role="status" className="px-5 py-4 rounded-2xl border border-gold/30 bg-gold/10 text-sm text-soft-white">Add your first {missing[0]} before you buy. <Link to={`/stock?tab=${missing[1]}`} className="text-gold font-bold underline">Go to {missing[1]}</Link></p>}

      <section aria-label="Orders" className="glass rounded-3xl border border-white/5 overflow-hidden">
        <h2 className="font-bold text-soft-white p-5 sm:px-6 border-b border-white/5">Orders</h2>
        {!orders.data ? !orders.error && <Loading /> : orders.data.orders.length === 0 ? <p className="dx-empty">No orders yet.</p> : (
          <>
            <ul className="divide-y divide-white/5">{orders.data.orders.map((o) => {
              const [label, badge] = STATUS[o.status];
              const waiting = ['ordered', 'part_received'].includes(o.status);
              return (
                <li key={o._id} aria-label={o.number} className="p-4 sm:px-6 flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 basis-60"><p className="font-bold text-soft-white break-words">{o.number}, {o.supplier?.name} <span className={`dx-badge ${badge} ml-1`}>{label}</span></p>
                    <p className="text-sm text-muted break-words">{o.lines.map((l) => `${l.name} ${amountText(l.quantity, l.unit)}${l.received ? ` (${amountText(l.received, l.unit)} came)` : ''}`).join(', ')}</p>
                    <p className="text-xs text-muted">{new Date(o.createdAt).toLocaleString()}{o.by ? `, ${personName(o.by)}` : ''}{o.endReason ? `. ${o.endReason}` : ''}</p></div>
                  {waiting && <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setOpen({ kind: 'delivery', order: o })} aria-label={`${o.number} arrived`} className="dx-btn-primary text-xs">It arrived</button><button type="button" onClick={() => setOpen({ kind: 'send', order: o })} aria-label={`Text of ${o.number}`} className="dx-btn-ghost text-xs">Send</button><button type="button" onClick={() => setOpen({ kind: 'end', order: o })} aria-label={`End ${o.number}`} className="dx-btn-ghost text-xs">{o.status === 'ordered' ? 'Cancel' : 'Rest is not coming'}</button></div>}
                </li>
              );
            })}</ul>
            <Pager page={orders.data.page} pages={orders.data.pages} total={orders.data.total} onPage={setOrderPage} />
          </>
        )}
      </section>

      <section aria-label="Deliveries" className="glass rounded-3xl border border-white/5 overflow-hidden">
        <h2 className="font-bold text-soft-white p-5 sm:px-6 border-b border-white/5">Deliveries</h2>
        {!bought.data ? !bought.error && <Loading /> : bought.data.purchases.length === 0 ? <p className="dx-empty">No deliveries yet.</p> : (
          <>
            <ul className="divide-y divide-white/5">{bought.data.purchases.map((p) => (
              <li key={p._id} className="p-4 sm:px-6 flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 basis-60"><p className="font-bold text-soft-white break-words">{p.supplier?.name}{p.billNumber ? `, bill ${p.billNumber}` : ''}{p.cancelledAt && <span className="dx-badge dx-badge-error ml-2">Cancelled</span>}</p>
                  <p className="text-sm text-muted break-words">{p.lines.map((l) => `${l.name} ${amountText(l.quantity, l.unit)} for ${money(l.total)}`).join(', ')}</p>
                  <p className="text-xs text-muted">{new Date(p.createdAt).toLocaleString()}{p.by ? `, ${personName(p.by)}` : ''}{p.cancelReason ? `. ${p.cancelReason}` : ''}</p></div>
                <div className="flex items-center gap-4"><p className={`font-bold whitespace-nowrap ${p.cancelledAt ? 'line-through text-muted' : 'text-soft-white'}`}>{money(p.total)}</p>{!p.cancelledAt && <button type="button" onClick={() => setOpen({ kind: 'cancel', purchase: p })} aria-label={`Cancel the delivery from ${p.supplier?.name}`} className="dx-btn-ghost text-xs">Cancel</button>}</div>
              </li>
            ))}</ul>
            <Pager page={bought.data.page} pages={bought.data.pages} total={bought.data.total} onPage={setPage} />
          </>
        )}
      </section>

      {open?.kind === 'order' && <Dialog wide title="New order" onClose={close}><LinesForm {...form} onSave={(body) => save(() => api.post('/purchases/orders', body), 'Order saved', ({ data }) => { setOpen({ kind: 'send', order: { ...data, supplier: form.suppliers.find((s) => s._id === data.supplier) } }); load(); })} /></Dialog>}
      {open?.kind === 'send' && <Dialog title={`Send ${open.order.number}`} onClose={close}><SendOrder order={open.order} /></Dialog>}
      {open?.kind === 'delivery' && <Dialog wide title="Record a delivery" onClose={close}><LinesForm delivery order={open.order} {...form} onSave={(body) => save(() => api.post('/purchases', body), 'Delivery saved', () => { setOpen({ kind: 'saved', supplier: form.suppliers.find((s) => s._id === body.supplier) }); load(); })} /></Dialog>}
      {open?.kind === 'saved' && <Dialog title="Delivery saved" onClose={close}><p className="text-soft-white">The stock is updated and the bill was added to what you owe {open.supplier?.name}.</p><div className="flex flex-wrap gap-3 mt-5"><button type="button" onClick={close} className="dx-btn-ghost flex-1">Pay later</button><Link to={`/stock?tab=suppliers&pay=${open.supplier?._id}`} className="dx-btn-primary flex-1 text-center">Pay now</Link></div></Dialog>}
      {open?.kind === 'cancel' && <Dialog title="Cancel this delivery?" onClose={close}><ReasonForm action="Cancel the delivery" busy={busy} onSubmit={({ reason }) => save(() => api.post(`/purchases/${open.purchase._id}/cancel`, { reason }), 'Delivery cancelled', saved)}><p className="text-sm text-muted">Its goods come out of the stock again and {money(open.purchase.total)} is no longer owed. Payments you already made stay on record.</p></ReasonForm></Dialog>}
      {open?.kind === 'end' && <Dialog title={open.order.status === 'ordered' ? `Cancel ${open.order.number}?` : `Close ${open.order.number}?`} onClose={close}><ReasonForm action={open.order.status === 'ordered' ? 'Cancel the order' : 'Close the order'} busy={busy} onSubmit={({ reason }) => save(() => api.post(`/purchases/orders/${open.order._id}/end`, { reason }), 'Saved', saved)}><p className="text-sm text-muted">Tell the supplier too: DineXis does not.</p></ReasonForm></Dialog>}
    </div>
  );
};

export default Buying;
