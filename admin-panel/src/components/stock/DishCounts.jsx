import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import Dialog from '../Dialog';
import Pager from '../Pager';
import { Chips, Rows } from '../ui';
import { LoadError, Loading, SearchBox, StockHead } from './parts';
import { errorText } from '../../utils/orderText';

const TYPES = {
  opening: 'Counting started', sale: 'Ordered', return: 'Order cancelled', waste: 'Wasted', received: 'Received', adjustment: 'Recounted',
};
const ACTIONS = [
  { type: 'received', label: 'Stock received', quantity: 'How many arrived?' },
  { type: 'waste', label: 'Thrown away', quantity: 'How many were thrown away?' },
  { type: 'count', label: 'Recount', quantity: 'How many are there now?' },
];

const Movements = ({ dish }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    let current = true;
    api.get('/inventory/movements', { params: { page, limit: 20, ...(dish && { product: dish._id }) } })
      .then((res) => { if (current) { setData(res.data); setError(''); } })
      .catch((err) => { if (current) setError(errorText(err, 'The history could not be loaded.')); });
    return () => { current = false; };
  }, [dish, page]);
  if (error) return <p role="alert" className="dx-alert-error">{error}</p>;
  if (!data) return <div role="status" className="dx-skeleton h-40"><span className="sr-only">Loading history…</span></div>;
  if (!data.movements.length) return <p className="dx-empty">Nothing recorded yet.</p>;
  return (
    <>
      <ul className="divide-y divide-line">
        {data.movements.map((m) => (
          <li key={m._id} className="py-3 flex justify-between gap-4 text-sm">
            <div className="min-w-0">
              <p className="text-ink font-semibold break-words">{dish ? '' : `${m.productName}: `}{TYPES[m.type]}{m.order?.orderNumber ? ` #${m.order.orderNumber}` : ''}{m.type === 'waste' ? ` (${m.quantity})` : ''}</p>
              {m.reason && <p className="text-soft break-words">{m.reason}</p>}
              <p className="text-[13px] text-soft">{new Date(m.createdAt).toLocaleString()}{m.by ? ` · ${m.by.firstName} ${m.by.lastName || ''}` : ''}</p>
            </div>
            <div className="text-right shrink-0">
              <p className={`font-bold ${m.change < 0 ? 'text-danger' : m.change > 0 ? 'text-ok' : 'text-soft'}`}>{m.change > 0 ? '+' : ''}{m.change}</p>
              <p className="text-[13px] text-soft">{m.balanceAfter} left</p>
            </div>
          </li>
        ))}
      </ul>
      <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
    </>
  );
};

/** Finished dishes that are counted, such as bottles or cakes. */
const DishCounts = () => {
  const [dishes, setDishes] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [onlyCounted, setOnlyCounted] = useState(false);
  const [open, setOpen] = useState(null); // { kind: 'tracking' | 'adjust' | 'history', dish }
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setDishes((await api.get('/inventory')).data);
      setError('');
    } catch (err) {
      setError(errorText(err, 'Stock could not be loaded.'));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (request, done) => {
    if (saving) return;
    setSaving(true);
    try {
      await request();
      toast.success(done);
      setOpen(null);
      load();
    } catch (err) {
      toast.error(errorText(err, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const openTracking = (dish) => { setForm({ count: '', low: dish.lowStockThreshold ?? 10 }); setOpen({ kind: 'tracking', dish }); };
  const openAdjust = (dish) => { setForm({ type: 'received', quantity: '', reason: '' }); setOpen({ kind: 'adjust', dish }); };

  const saveTracking = (event) => {
    event.preventDefault();
    const { dish } = open;
    save(() => api.put(`/inventory/${dish._id}/tracking`, {
      trackStock: true, lowStockThreshold: Number(form.low), ...(!dish.trackStock && { count: Number(form.count) }),
    }), `${dish.name} saved`);
  };
  const stopTracking = () => save(
    () => api.put(`/inventory/${open.dish._id}/tracking`, { trackStock: false }), `${open.dish.name} is no longer counted`
  );
  const saveAdjust = (event) => {
    event.preventDefault();
    save(() => api.post(`/inventory/${open.dish._id}/adjustments`, {
      type: form.type, quantity: Number(form.quantity), reason: form.reason,
    }), `${open.dish.name} updated`);
  };

  const shown = (dishes || []).filter((d) => (!onlyCounted || d.trackStock)
    && `${d.name} ${d.category}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <>
      <StockHead tab="dishes" title="Dish counts" note="For dishes you buy or prepare in batches. Orders take from the count and stop at zero; dishes that are not counted can always be ordered."
        actions={<button type="button" onClick={() => setOpen({ kind: 'history' })} className="dx-btn-ghost">All changes</button>} />
      <LoadError error={error} load={load} />
      {!dishes ? !error && <Loading /> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3"><Chips label="Which dishes" options={[[false, 'All dishes'], [true, 'Only counted dishes']]} value={onlyCounted} onChange={setOnlyCounted} /><SearchBox label="Search dishes" value={search} onChange={setSearch} /></div>
          <Rows label="Dishes and how many are left" cols="minmax(9rem,1.4fr) minmax(6rem,1fr) 9rem 5rem 15.5rem" head={['Dish', 'Category', 'Left', 'Warn at>', '']} empty="No dishes match."
            items={shown.map((dish) => ({
              key: dish._id, label: dish.name,
              cells: [
                <span key="n"><strong>{dish.name}</strong>{dish.isAvailable === false && <span className="dx-badge dx-badge-error ml-2">Marked sold out</span>}</span>, <span key="c" className="text-soft">{dish.category}</span>,
                !dish.trackStock ? <span key="l" className="text-soft">Not counted</span> : <span key="l" className="inline-flex items-center gap-2.5 font-bold">{dish.countInStock}{dish.countInStock <= 0 ? <span className="dx-badge dx-badge-error">None left</span> : dish.isLow && <span className="dx-badge dx-badge-warning">Low</span>}</span>,
                dish.trackStock && dish.lowStockThreshold,
                <span key="b" className="flex flex-wrap items-center tabled:justify-end gap-x-3 gap-y-1">
                  {dish.trackStock && <button type="button" onClick={() => setOpen({ kind: 'history', dish })} className="dx-link">History</button>}
                  {dish.trackStock && <button type="button" onClick={() => openTracking(dish)} className="dx-link">Counting</button>}
                  {dish.trackStock ? <button type="button" onClick={() => openAdjust(dish)} className="dx-btn-ghost dx-small">Change</button> : <button type="button" onClick={() => openTracking(dish)} className="dx-btn-ghost dx-small">Count this dish</button>}
                </span>,
              ],
            }))} />
        </>
      )}

      {open?.kind === 'history' && (
        <Dialog wide title={open.dish ? `Changes to ${open.dish.name}` : 'All stock changes'} onClose={() => setOpen(null)}><Movements dish={open.dish} /></Dialog>
      )}
      {open?.kind === 'tracking' && (
        <Dialog title={`Count ${open.dish.name}`} onClose={() => setOpen(null)}>
          <form onSubmit={saveTracking} className="space-y-4">
            {!open.dish.trackStock && (
              <div>
                <label htmlFor="stock-count" className="dx-label">How many are there now?</label>
                <input id="stock-count" data-autofocus type="number" min="0" step="1" required value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} className="dx-input" />
              </div>
            )}
            <div>
              <label htmlFor="stock-low" className="dx-label">Warn when this many or fewer are left</label>
              <input id="stock-low" type="number" min="0" step="1" required value={form.low} onChange={(e) => setForm({ ...form, low: e.target.value })} className="dx-input" />
            </div>
            <div className="flex flex-wrap gap-3">
              {open.dish.trackStock && <button type="button" disabled={saving} onClick={stopTracking} className="dx-btn-danger flex-1">Stop counting</button>}
              <button type="submit" disabled={saving} className="dx-btn-primary flex-1">{saving ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Dialog>
      )}
      {open?.kind === 'adjust' && (
        <Dialog title={`Change ${open.dish.name}`} onClose={() => setOpen(null)}>
          <form onSubmit={saveAdjust} className="space-y-4">
            <p className="text-sm text-soft">There are {open.dish.countInStock} now.</p>
            <div>
              <label htmlFor="stock-type" className="dx-label">What happened?</label>
              <select id="stock-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="dx-input">
                {ACTIONS.map((a) => <option key={a.type} value={a.type}>{a.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="stock-quantity" className="dx-label">{ACTIONS.find((a) => a.type === form.type).quantity}</label>
              <input id="stock-quantity" data-autofocus type="number" min={form.type === 'count' ? 0 : 1} step="1" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="dx-input" />
            </div>
            <div>
              <label htmlFor="stock-reason" className="dx-label">Reason</label>
              <input id="stock-reason" required minLength={3} maxLength={300} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="dx-input" placeholder="e.g. morning delivery" />
            </div>
            <button type="submit" disabled={saving} className="dx-btn-primary w-full">{saving ? 'Saving…' : 'Save'}</button>
          </form>
        </Dialog>
      )}
    </>
  );
};

export default DishCounts;
