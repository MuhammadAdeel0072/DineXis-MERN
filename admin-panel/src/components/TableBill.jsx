import { useState } from 'react';
import Dialog from './Dialog';
import PaymentForm from './PaymentForm';
import ReasonForm from './ReasonForm';
import ReceiptButtons from './ReceiptButtons';
import { useAuth } from '../hooks/useAuth';
import { dueOf, orderName, rupees } from '../utils/orderText';

const DISH_STATE = { pending: 'Sent', preparing: 'Cooking', cooking: 'Cooking', ready: 'Ready', served: 'Served' };
const DISH_BADGE = { ready: 'dx-badge-success', preparing: 'dx-badge-warning', cooking: 'dx-badge-warning' };

/** Choose which dishes go to the new bill. */
const SplitForm = ({ bill, busy, onSplit }) => {
  const [chosen, setChosen] = useState({});
  const items = bill.orderItems.filter((item) => chosen[item._id] > 0).map((item) => ({ itemId: item._id, qty: chosen[item._id] }));
  const all = bill.orderItems.reduce((sum, item) => sum + item.qty, 0) === items.reduce((sum, item) => sum + item.qty, 0);
  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSplit(items); }}>
      <p className="text-sm text-muted">Choose how many of each dish go to a new bill. To let guests share one bill by amount, use “Split the bill” when you take the payment.</p>
      {bill.orderItems.map((item) => (
        <label key={item._id} className="flex items-center justify-between gap-4 text-soft-white">
          <span className="min-w-0 break-words">{item.name}{item.variantName ? ` (${item.variantName})` : ''}, {item.qty} on this bill</span>
          <input type="number" min="0" max={item.qty} step="1" value={chosen[item._id] ?? 0} onChange={(e) => setChosen({ ...chosen, [item._id]: Number(e.target.value) })} className="dx-input !w-24 shrink-0" />
        </label>
      ))}
      {all && <p role="alert" className="text-sm text-error">Leave at least one dish on this bill.</p>}
      <button type="submit" disabled={busy || !items.length || all} className="dx-btn-primary w-full disabled:opacity-40">Make a new bill</button>
    </form>
  );
};

/** One open bill of a table. `act(work, message)` runs a request and loads again. */
const TableBill = ({ bill, table, tables, busy, act, api, onPaid }) => {
  const { can } = useAuth();
  const [open, setOpen] = useState(null); // 'pay' | 'move' | 'join' | 'split' | 'cancel' | { item }
  const close = () => setOpen(null);
  const post = (path, body, message) => act(async () => { await api.post(`/tables/bills/${bill._id}/${path}`, body); close(); }, message);

  const touched = bill.isPaid || bill.paidAmount > 0 || bill.paymentStatus === 'pending';
  const others = tables.flatMap((t) => t.bills.filter((b) => b._id !== bill._id && !b.isPaid && !b.paidAmount && b.paymentStatus !== 'pending').map((b) => ({ ...b, on: t.number })));
  const free = tables.filter((t) => t.inUse && t._id !== table._id && t.bills.length === 0);
  const pay = (payment) => act(async () => {
    const { data } = await api.post(`/pos/orders/${bill._id}/pay`, payment);
    close();
    onPaid(data);
  });

  return (
    <article aria-label={`Bill ${orderName(bill)}`} className="glass rounded-3xl border border-white/10 p-5 space-y-4">
      <div className="flex justify-between gap-3">
        <h3 className="font-bold text-soft-white">{orderName(bill)}<span className="block text-sm text-muted font-normal">{[bill.shippingAddress?.fullName, bill.guests && `${bill.guests} guests`].filter(Boolean).join(', ')}</span></h3>
        <p className="text-right font-bold text-gold text-xl">{rupees(bill.totalPrice)}<span className="block text-sm font-normal text-muted">{bill.isPaid ? 'Paid' : bill.paymentStatus === 'pending' ? 'Transfer to check' : bill.paidAmount > 0 ? `${rupees(dueOf(bill))} to pay` : 'Not paid'}</span></p>
      </div>
      <ul className="divide-y divide-white/5">
        {bill.orderItems.map((item) => (
          <li key={item._id} className="py-2 flex items-center gap-3 text-sm">
            <div className="flex-1 min-w-0">
              <p className="text-soft-white break-words">{item.qty} × {item.name}{item.variantName ? ` (${item.variantName})` : ''}</p>
              {item.selectedOptions?.length > 0 && <p className="text-muted break-words">{item.selectedOptions.map((o) => o.optionName).join(', ')}</p>}
              {item.notes && <p className="text-gold break-words">Note: {item.notes}</p>}
            </div>
            <span className={`dx-badge ${DISH_BADGE[item.status] || 'dx-badge-info'} shrink-0`}>{DISH_STATE[item.status] || item.status}</span>
            <span className="text-soft-white shrink-0">{rupees(item.price * item.qty)}</span>
            {can('orders.cancel') && !touched && bill.orderItems.length + item.qty > 2 && (
              <button type="button" onClick={() => setOpen({ item })} aria-label={`Take ${item.name} off the bill`} className="dx-btn-ghost text-xs shrink-0">Take off</button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {!bill.isPaid && bill.paymentStatus !== 'pending' && <button type="button" disabled={busy} onClick={() => setOpen('pay')} className="dx-btn-primary text-xs">Take payment</button>}
        {bill.orderItems.some((item) => item.status === 'ready') && <button type="button" disabled={busy} onClick={() => post('served', {}, 'Marked as served')} className="dx-btn-primary text-xs">Ready dishes served</button>}
        {bill.isPaid && ['READY_FOR_DELIVERY'].includes(bill.status) && <button type="button" disabled={busy} onClick={() => act(() => api.put(`/orders/${bill._id}/status`, { status: 'DELIVERED' }), `Bill ${orderName(bill)} is finished`)} className="dx-btn-primary text-xs">Guests have left</button>}
        <ReceiptButtons order={bill} />
        <button type="button" disabled={busy} onClick={() => setOpen('move')} className="dx-btn-ghost text-xs">Move</button>
        {!touched && <button type="button" disabled={busy} onClick={() => setOpen('split')} className="dx-btn-ghost text-xs">Split dishes</button>}
        {!touched && others.length > 0 && <button type="button" disabled={busy} onClick={() => setOpen('join')} className="dx-btn-ghost text-xs">Join</button>}
        {can('orders.cancel') && <button type="button" disabled={busy} onClick={() => setOpen('cancel')} className="dx-btn-ghost text-xs">Cancel bill</button>}
      </div>
      {bill.isPaid && bill.status !== 'READY_FOR_DELIVERY' && <p className="text-sm text-muted">Paid. The table is free again after the kitchen has finished and the guests have left.</p>}

      {open === 'pay' && <Dialog title={`Payment for ${orderName(bill)}`} onClose={close}><PaymentForm bill={bill} busy={busy} onPay={pay} /></Dialog>}
      {open === 'split' && <Dialog title={`Split ${orderName(bill)}`} onClose={close}><SplitForm bill={bill} busy={busy} onSplit={(items) => post('split', { items }, 'The new bill is on this table')} /></Dialog>}
      {open === 'move' && (
        <Dialog title="Move to which table?" onClose={close}>
          <div className="grid grid-cols-2 gap-3">
            {free.length === 0 && <p className="dx-empty col-span-full">No other table is free.</p>}
            {free.map((t) => <button key={t._id} type="button" disabled={busy} onClick={() => post('move', { tableId: t._id }, `Moved to table ${t.number}`)} className="dx-btn-ghost justify-between">{t.number}<span className="text-muted">{t.seats} seats</span></button>)}
          </div>
        </Dialog>
      )}
      {open === 'join' && (
        <Dialog title={`Join ${orderName(bill)} with which bill?`} onClose={close}>
          <div className="grid gap-3">
            <p className="text-sm text-muted">All dishes go to the bill you choose, and {orderName(bill)} is closed.</p>
            {others.map((b) => <button key={b._id} type="button" disabled={busy} onClick={() => post('join', { orderId: b._id }, `Joined with ${orderName(b)}`)} className="dx-btn-ghost justify-between">Table {b.on}, {orderName(b)}<span className="text-gold">{rupees(b.totalPrice)}</span></button>)}
          </div>
        </Dialog>
      )}
      {open === 'cancel' && (
        <Dialog title={`Cancel bill ${orderName(bill)}?`} onClose={close}>
          <ReasonForm action="Cancel this bill" busy={busy} onSubmit={({ reason }) => act(async () => { await api.post(`/orders/${bill._id}/cancel`, { reason }); close(); }, 'Bill cancelled')}>
            <p className="text-sm text-muted">The kitchen stops cooking and the bill ends without a sale.{touched ? ' Money that was taken has to be given back under Payments.' : ''}</p>
          </ReasonForm>
        </Dialog>
      )}
      {open?.item && (
        <Dialog title={`Take ${open.item.name} off the bill?`} onClose={close}>
          <ReasonForm action="Take it off" max={open.item.qty} busy={busy} onSubmit={({ reason, qty }) => post('remove', { itemId: open.item._id, qty, reason }, `${open.item.name} is off the bill`)}>
            <p className="text-sm text-muted">{open.item.status === 'pending' ? 'The kitchen has not started it.' : 'The kitchen has already started it, so it is recorded as waste.'} The reason is kept under Activity.</p>
          </ReasonForm>
        </Dialog>
      )}
    </article>
  );
};

export default TableBill;
