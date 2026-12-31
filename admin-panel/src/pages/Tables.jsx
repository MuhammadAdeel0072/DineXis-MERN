import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ChevronLeft, Plus } from 'lucide-react';
import api, { socket } from '../services/api';
import { spaced } from '../utils/spaced';
import PageTitle from '../components/PageTitle';
import { Chips, Notice } from '../components/ui';
import Dialog from '../components/Dialog';
import DishPicker from '../components/DishPicker';
import CartLines from '../components/CartLines';
import TableBill from '../components/TableBill';
import SaleDone from '../components/SaleDone';
import { useAuth } from '../hooks/useAuth';
import { useQuote } from '../hooks/useQuote';
import { newId, toItems, addLine, changeLine } from '../utils/cartLines';
import { errorText, isLate, orderName, rupees, waitOf } from '../utils/orderText';
import { useNewest } from '../hooks/useNewest';

// Said in words as well as in colour.
const LOOKS = {
  free: ['Free', 'bg-card border border-line'], eating: ['Eating', 'bg-peach'], paid: ['Paid', 'bg-ok-bg'],
  booked: ['Booked', 'bg-info-bg'], late: ['Waiting too long', 'bg-danger-bg'], out_of_use: ['Not in use', 'bg-card border border-dashed border-edge opacity-70'],
};
const lookOf = (table) => {
  if (table.state === 'free' || table.state === 'out_of_use') return table.state;
  if (table.state === 'reserved') return 'booked';
  if (table.bills.length && table.bills.every((bill) => bill.isPaid)) return 'paid';
  return table.bills.some(isLate) ? 'late' : 'eating';
};

const minutesOpen = (bills) => Math.floor((Date.now() - Math.min(...bills.map((b) => new Date(b.openedAt).getTime()))) / 60000);
const stayText = (minutes) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);

const TableForm = ({ table, busy, onSave, onRemove }) => {
  const [form, setForm] = useState({ number: table?.number || '', seats: table?.seats || 4, area: table?.area || '', inUse: table?.inUse ?? true });
  const set = (change) => setForm({ ...form, ...change });
  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSave({ ...form, seats: Number(form.seats) }); }}>
      <div><label htmlFor="table-number" className="dx-label">Table number or name</label>
        <input id="table-number" data-autofocus required maxLength={30} value={form.number} onChange={(e) => set({ number: e.target.value })} className="dx-input" /></div>
      <div><label htmlFor="table-seats" className="dx-label">Seats</label>
        <input id="table-seats" type="number" min="1" max="100" step="1" required value={form.seats} onChange={(e) => set({ seats: e.target.value })} className="dx-input" /></div>
      <div><label htmlFor="table-area" className="dx-label">Area (optional)</label>
        <input id="table-area" maxLength={60} placeholder="Garden, first floor" value={form.area} onChange={(e) => set({ area: e.target.value })} className="dx-input" /></div>
      {table && (
        <label className="flex items-center gap-3 min-h-[44px] text-ink">
          <input type="checkbox" checked={form.inUse} onChange={(e) => set({ inUse: e.target.checked })} className="w-5 h-5" />
          Guests can be seated here
        </label>
      )}
      <div className="flex gap-3">
        {table && <button type="button" disabled={busy} onClick={onRemove} className="dx-btn-danger flex-1">Remove table</button>}
        <button type="submit" disabled={busy} className="dx-btn-primary flex-1">{table ? 'Save table' : 'Add table'}</button>
      </div>
    </form>
  );
};

/** One table: its bills, and new dishes for the kitchen. */
const TableView = ({ table, tables, products, busy, act, onBack, onPaid }) => {
  const [bills, setBills] = useState(null);
  const [error, setError] = useState('');
  const [cart, setCart] = useState([]);
  const [guests, setGuests] = useState('');
  const [note, setNote] = useState('');
  const [target, setTarget] = useState(''); // which bill, when there are several
  const requestId = useRef(newId()); // one per round, so a retry cannot send twice
  const { quote, quoteError } = useQuote(cart);

  // The list of tables is loaded again after every change, and then the bills are.
  useEffect(() => {
    let current = true;
    api.get(`/tables/${table._id}`)
      .then((res) => { if (current) { setBills(res.data.bills); setError(''); } })
      .catch((err) => { if (current) setError(errorText(err, 'The bills of this table could not be loaded.')); });
    return () => { current = false; };
  }, [table]);

  const setLines = (edit) => { requestId.current = newId(); setCart(edit); };
  const unpaid = (bills || []).filter((bill) => !bill.isPaid);
  const chosen = unpaid.find((bill) => bill._id === target);
  const send = () => act(async () => {
    const { data } = await api.post(`/tables/${table._id}/orders`, {
      orderItems: toItems(cart), orderId: chosen?._id, guests: guests ? Number(guests) : undefined, note, requestId: requestId.current,
    });
    setLines([]);
    setNote('');
    setGuests('');
    toast.success(data.created ? `Sent to the kitchen, bill ${orderName(data.order)}` : `Added to bill ${orderName(data.order)}`);
  });

  return (
    <div className="space-y-6">
      <PageTitle title={`Table ${table.number}`} actions={<button type="button" onClick={onBack} className="dx-btn-ghost"><ChevronLeft className="w-4 h-4" aria-hidden="true" />All tables</button>}>{[`${table.seats} seats`, table.area, table.bills.length > 0 && stayText(minutesOpen(table.bills))].filter(Boolean).join(' · ')}</PageTitle>
      {table.reservation && <Notice kind="info">{table.reservation.status === 'Seated' ? 'Seated' : 'Booked'}: {table.reservation.name}, {table.reservation.guests} guests, {table.reservation.time}</Notice>}
      {error && <p role="alert" className="dx-alert-error">{error}</p>}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,400px)] gap-6 items-start">
        {table.inUse ? <DishPicker products={products} onAdd={(line) => setLines((old) => addLine(old, line))} /> : <p className="dx-empty">This table is not in use.</p>}
        <div className="space-y-4 min-w-0">
          {cart.length > 0 && (
            <section aria-label="New dishes" className="dx-card p-5 space-y-4">
              <h2 className="text-sm font-semibold text-rust">New dishes</h2>
              <CartLines cart={cart} quote={quote} onChange={(key, fields) => setLines((old) => changeLine(old, key, fields))} />
              {unpaid.length > 1 && (
                <div><label htmlFor="round-bill" className="dx-label">Which bill?</label>
                  <select id="round-bill" value={target} onChange={(e) => setTarget(e.target.value)} className="dx-input">
                    <option value="">Choose a bill</option>
                    {unpaid.map((bill) => <option key={bill._id} value={bill._id}>{orderName(bill)}, {rupees(bill.totalPrice)}</option>)}
                  </select></div>
              )}
              {unpaid.length === 0 && <div><label htmlFor="round-guests" className="dx-label">Guests (optional)</label><input id="round-guests" type="number" min="1" max="100" step="1" value={guests} onChange={(e) => setGuests(e.target.value)} className="dx-input" /></div>}
              <input aria-label="Note for the kitchen" placeholder="Note for the kitchen (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className="dx-input" />
              {quoteError && <p role="alert" className="text-sm text-danger">{quoteError}</p>}
              <p className="flex justify-between font-bold text-ink"><span>New dishes with tax</span><span className="text-rust">{quote ? rupees(quote.totalPrice) : '…'}</span></p>
              <button type="button" disabled={busy || !quote || !bills || (unpaid.length > 1 && !chosen)} onClick={send} className="dx-btn-primary dx-big">Send to kitchen</button>
            </section>
          )}
          {!bills ? (!error && <div role="status" className="dx-skeleton h-40"><span className="sr-only">Loading bills…</span></div>)
            : bills.length === 0 ? (cart.length === 0 && <p className="dx-empty dx-card">No open bill. Tap a dish to start one.</p>)
              : bills.map((bill) => <TableBill key={bill._id} bill={bill} table={table} tables={tables} busy={busy} act={act} api={api} onPaid={onPaid} />)}
        </div>
      </div>
    </div>
  );
};

const Tables = () => {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tables, setTables] = useState(null);
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [area, setArea] = useState(null); // null: all of them
  const [form, setForm] = useState(null); // {} for a new table, or a table
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);

  const newest = useNewest();
  const load = useCallback(() => {
    const isNewest = newest();
    return Promise.all([api.get('/tables'), api.get('/products')])
      .then(([list, menu]) => { if (!isNewest()) return; setTables(list.data.tables); setProducts(menu.data); setError(''); })
      .catch((err) => { if (isNewest()) setError(errorText(err, 'The tables could not be loaded. Check your connection.')); });
  }, [newest]);
  useEffect(() => {
    load();
    const onAction = ({ type } = {}) => { if (['tablesUpdate', 'reservationUpdate', 'menuUpdate'].includes(type)) load(); };
    const timer = setInterval(load, 30000);
    const live = spaced(load);
    socket.on('orderUpdate', live);
    socket.on('adminAction', onAction);
    return () => { clearInterval(timer); live.stop(); socket.off('orderUpdate', live); socket.off('adminAction', onAction); };
  }, [load]);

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
  const save = (body) => act(async () => {
    if (form._id) await api.put(`/tables/${form._id}`, body); else await api.post('/tables', body);
    setForm(null);
  }, `Table ${body.number} saved`);
  const remove = () => {
    if (window.confirm(`Remove table ${form.number}? Its past bills are kept.`)) act(async () => { await api.delete(`/tables/${form._id}`); setForm(null); }, `Table ${form.number} removed`);
  };

  const table = tables?.find((t) => t._id === params.get('table'));
  if (table) {
    return (
      <>
        <TableView key={table._id} table={table} tables={tables} products={products} busy={busy} act={act} onBack={() => setParams({})} onPaid={setDone} />
        {done && <SaleDone order={done.order} payment={done.payment} closeText="Done" onClose={() => setDone(null)} />}
      </>
    );
  }
  const areas = [...new Set((tables || []).map((t) => t.area))].sort();
  const count = (state) => tables.filter((t) => t.state === state).length;
  return (
    <div className="space-y-6">
      <PageTitle title="Tables" actions={can('tables.manage') && <>{tables?.length > 0 && <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)} className="dx-btn-ghost">{editing ? 'Stop editing' : 'Edit tables'}</button>}<button type="button" onClick={() => setForm({})} className="dx-btn-ghost"><Plus className="w-5 h-5" aria-hidden="true" />Add table</button></>}>{tables?.length > 0 && [`${tables.length} tables`, `${count('occupied')} in use`, `${count('free')} free`, count('reserved') && `${count('reserved')} booked soon`].filter(Boolean).join(' · ')}</PageTitle>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {editing && <p role="status" className="text-sm text-rust">Tap a table to change its number, seats or area.</p>}
      {!tables ? (!error && <div role="status" className="dx-skeleton h-64"><span className="sr-only">Loading tables…</span></div>)
        : tables.length === 0 ? <p className="dx-empty dx-card">No tables yet. {can('tables.manage') ? 'Add your first table to take dine-in orders on it.' : 'Ask a manager to add them.'}</p>
          : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                {areas.length > 1 ? <Chips label="Area" options={[[null, 'All areas'], ...areas.map((a) => [a, a || 'No area'])]} value={area} onChange={setArea} /> : <span />}
                <ul aria-label="Colours" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">{['free', 'eating', 'paid', 'booked', 'late'].map((key) => <li key={key} className="flex items-center gap-2"><span aria-hidden="true" className={`w-4 h-4 rounded-[5px] !border !border-solid !border-edge ${LOOKS[key][1]}`} />{LOOKS[key][0]}</li>)}</ul>
              </div>
              <div className="bg-tint rounded-[32px] p-5 md:p-8 space-y-6">
                {areas.filter((a) => area === null || a === area).map((name) => (
                  <section key={name} aria-label={name || 'Tables'} className="space-y-4">
                    {(name || areas.length > 1) && <h2 className="dx-h2">{name || 'No area'}</h2>}
                    <ul className="flex flex-wrap gap-4 md:gap-6">
                      {tables.filter((t) => t.area === name).map((t) => {
                        const key = lookOf(t);
                        const ready = t.bills.reduce((sum, bill) => sum + bill.ready, 0);
                        const total = rupees(t.bills.reduce((sum, bill) => sum + bill.totalPrice, 0));
                        const line = { free: 'Free', eating: t.bills.length ? `${total} · ${stayText(minutesOpen(t.bills))}` : 'Guests are here', paid: 'Paid', late: `Food late, ${Math.max(0, ...t.bills.filter(isLate).map(waitOf))} min`, booked: t.reservation ? `${t.reservation.time}, ${t.reservation.name}` : 'Booked soon', out_of_use: 'Not in use' }[key];
                        return (
                          <li key={t._id} className="max-sm:w-[calc(50%-0.5rem)]">
                            <button type="button" aria-label={`${t.number}, ${t.seats} seats, ${line}`} onClick={() => (editing ? setForm(t) : setParams({ table: t._id }))} className={`w-full min-h-32 px-4 py-3 text-center flex flex-col items-center justify-center gap-0.5 transition duration-200 hover:brightness-95 active:scale-[0.98] ${t.seats > 2 ? 'sm:min-w-[200px] rounded-3xl' : 'sm:min-w-[150px] rounded-[40px]'} ${LOOKS[key][1]}`}>
                              <span className="font-bold text-lg dx-break">{/^\d+$/.test(t.number) ? `Table ${t.number}` : t.number}</span>
                              <span className="text-sm text-soft">{t.seats} seats</span>
                              <span className="text-sm font-semibold dx-break">{line}</span>
                              {ready > 0 && <span className="text-sm font-semibold text-ok">{ready} ready to serve</span>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </>
          )}
      {form && <Dialog title={form._id ? `Table ${form.number}` : 'Add a table'} onClose={() => setForm(null)}><TableForm table={form._id ? form : null} busy={busy} onSave={save} onRemove={remove} /></Dialog>}
    </div>
  );
};

export default Tables;
