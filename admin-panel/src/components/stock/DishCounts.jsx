import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { AlertCircle, Search } from 'lucide-react';
import api from '../services/api';
import Dialog from '../components/Dialog';
import Pager from '../components/Pager';
import { errorText } from '../utils/orderText';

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
      <ul className="divide-y divide-white/5">
        {data.movements.map((m) => (
          <li key={m._id} className="py-3 flex justify-between gap-4 text-sm">
            <div className="min-w-0">
              <p className="text-soft-white font-semibold break-words">{dish ? '' : `${m.productName}: `}{TYPES[m.type]}{m.order?.orderNumber ? ` #${m.order.orderNumber}` : ''}{m.type === 'waste' ? ` (${m.quantity})` : ''}</p>
              {m.reason && <p className="text-muted break-words">{m.reason}</p>}
              <p className="text-xs text-muted">{new Date(m.createdAt).toLocaleString()}{m.by ? ` · ${m.by.firstName} ${m.by.lastName || ''}` : ''}</p>
            </div>
            <div className="text-right shrink-0">
              <p className={`font-bold ${m.change < 0 ? 'text-error' : m.change > 0 ? 'text-success' : 'text-muted'}`}>{m.change > 0 ? '+' : ''}{m.change}</p>
              <p className="text-xs text-muted">{m.balanceAfter} left</p>
            </div>
          </li>
        ))}
      </ul>
      <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
    </>
  );
};

const Stock = () => {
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
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Dish <span className="text-gold">Stock</span></h1>
          <p className="text-muted mt-2 text-sm">Orders take from the count of a dish and stop when it reaches zero. Dishes that are not counted can always be ordered.</p>
        </div>
        <button type="button" onClick={() => setOpen({ kind: 'history' })} className="dx-btn-ghost">All changes</button>
      </header>

      {error && (
        <div className="dx-alert-error" role="alert">
          <AlertCircle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
          <p className="flex-1">{error}</p>
          <button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      )}

      <div className="flex flex-wrap gap-4 items-center">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
          <input type="search" aria-label="Search dishes" placeholder="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input !pl-10" />
        </div>
        <label className="flex items-center gap-3 min-h-[44px] text-sm text-soft-white">
          <input type="checkbox" checked={onlyCounted} onChange={(e) => setOnlyCounted(e.target.checked)} className="w-5 h-5 accent-[#d4af37]" /> Only counted dishes
        </label>
      </div>

      {!dishes ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading stock…</span></div>) : (
        <div className="glass rounded-3xl border border-white/5 overflow-hidden">
          <div className="dx-table-wrap">
            <table className="w-full text-left">
              <caption className="sr-only">Dishes and how many are left</caption>
              <thead>
                <tr className="bg-white/5 border-b border-white/10 text-gold text-sm">
                  <th scope="col" className="py-4 px-4 sm:px-6">Dish</th>
                  <th scope="col" className="py-4 px-4 sm:px-6">Left</th>
                  <th scope="col" className="py-4 px-4 sm:px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {shown.length === 0 && <tr><td colSpan="3" className="dx-empty">No dishes match.</td></tr>}
                {shown.map((dish) => (
                  <tr key={dish._id}>
                    <td className="px-4 sm:px-6 py-4">
                      <p className="font-bold text-soft-white break-words">{dish.name}</p>
                      <p className="text-sm text-muted">{dish.category}{dish.isAvailable === false ? ' · marked sold out' : ''}</p>
                    </td>
                    <td className="px-4 sm:px-6 py-4">
                      {!dish.trackStock ? <span className="text-muted text-sm">Not counted</span> : (
                        <span className="flex items-center gap-3 text-soft-white font-bold text-lg">{dish.countInStock}
                          {dish.countInStock <= 0 ? <span className="dx-badge dx-badge-error">None left</span> : dish.isLow && <span className="dx-badge dx-badge-warning">Low</span>}
                        </span>
                      )}
                    </td>
                    <td className="px-4 sm:px-6 py-4">
                      <div className="flex flex-wrap justify-end gap-2">
                        {dish.trackStock && <button type="button" onClick={() => openAdjust(dish)} className="dx-btn-ghost text-xs">Change</button>}
                        {dish.trackStock && <button type="button" onClick={() => setOpen({ kind: 'history', dish })} className="dx-btn-ghost text-xs">History</button>}
                        <button type="button" onClick={() => openTracking(dish)} className="dx-btn-ghost text-xs">{dish.trackStock ? 'Counting' : 'Count this dish'}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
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
            <p className="text-sm text-muted">There are {open.dish.countInStock} now.</p>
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
    </div>
  );
};

export default Stock;
