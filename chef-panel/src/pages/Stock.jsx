import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { Answer, Chips, Field, LoadError, Loading, SearchField, Sheet } from '../components/ui';

// The server keeps grams, millilitres and pieces.
const BIG = { g: 'kg', ml: 'litre' };
const CAUSES = ['Spoiled', 'Expired', 'Dropped or spilled', 'Cooked wrong', 'Other'];
const tidy = (n) => Math.round(n * 1000) / 1000;
const amountText = (quantity, unit) => {
  if (unit === 'piece') return `${tidy(quantity)} ${quantity === 1 ? 'piece' : 'pieces'}`;
  return Math.abs(quantity) >= 1000 ? `${tidy(quantity / 1000)} ${BIG[unit]}${unit === 'ml' && quantity !== 1000 ? 's' : ''}` : `${tidy(quantity)} ${unit}`;
};
const newForm = (item, kind) => ({ item, kind, text: '', big: true, cause: '', requestId: `${Date.now()}-${Math.random().toString(36).slice(2)}` });

/** Write down what was thrown away, or how much is really there. */
const Stock = () => {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState('');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/stock/ingredients');
      setItems(data.ingredients.filter((i) => i.inUse));
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Check the connection and try again.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const { item, kind, requestId, cause } = form;
    const quantity = tidy(Number(form.text) * (form.big && BIG[item.unit] ? 1000 : 1));
    try {
      if (kind === 'waste') await api.post('/stock/waste', { ingredient: item._id, quantity, cause, requestId });
      else await api.post('/stock/counts', { lines: [{ ingredient: item._id, quantity }], requestId });
      toast.success(kind === 'waste' ? `Wasted: ${amountText(quantity, item.unit)} ${item.name}` : `${item.name} counted`);
      setForm(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'This could not be saved. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const low = (items || []).filter((i) => i.isLow).length;
  const show = chosen || (low ? 'low' : 'all'); // what is running out comes first
  const wanted = search.trim().toLowerCase();
  const shown = (items || []).filter((i) => (wanted ? i.name.toLowerCase().includes(wanted) : show === 'all' || i.isLow));
  const waste = form?.kind === 'waste';
  return (
    <>
      <h1 className="sr-only">Stock</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Chips label="Which ingredients" value={wanted ? 'all' : show} onChange={(id) => { setChosen(id); setSearch(''); }} options={[['low', `Running low ${low}`], ['all', 'All ingredients']]} />
        <SearchField label="Search ingredients" value={search} onChange={setSearch} />
      </div>
      {error && <LoadError title="The stock could not be loaded" message={error} onRetry={load} />}
      {!items ? !error && <Loading label="Loading the stock" count={4} height="h-[104px]" className="space-y-4" /> : shown.length === 0 ? (
        <p className="dx-text text-soft text-center py-16">{!items.length ? 'A manager has not added any ingredients yet.' : wanted ? 'No ingredient has that name.' : 'Nothing is running low.'}</p>
      ) : (
        <ul className="space-y-4">
          {shown.map((item) => (
            <li key={item._id} aria-label={item.name} className="dx-card flex flex-wrap items-center gap-x-5 gap-y-3 min-h-[104px] px-5 md:px-6 py-4">
              <div className="flex-1 min-w-[8rem]">
                <p className="dx-name dx-break">{item.name}</p>
                <p className={`dx-text ${item.isLow ? 'text-danger' : 'text-ok'}`}>{item.isLow ? `Running low, the limit is ${amountText(item.lowAt, item.unit)}` : 'Enough'}</p>
              </div>
              <p className="dx-num">{amountText(item.quantity, item.unit)}</p>
              <div className="grid grid-cols-2 gap-3 w-full md:w-auto">
                <button type="button" onClick={() => setForm(newForm(item, 'waste'))} aria-label={`Waste ${item.name}`} className="dx-btn-ghost">Waste</button>
                <button type="button" onClick={() => setForm(newForm(item, 'count'))} aria-label={`Count ${item.name}`} className="dx-btn-primary">Count</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={!!form} wide title={form ? (waste ? `${form.item.name} thrown away` : `Count ${form.item.name}`) : ''} onClose={() => { if (!busy) setForm(null); }}>
        {form && (
          <form onSubmit={save}>
            <div className="grid grid-cols-2 gap-3.5 items-end">
              <Field data-first label={waste ? 'How much was thrown away?' : 'How much is there now?'} type="number" inputMode="decimal" min={waste ? 0.001 : 0} step="any" required value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
              {BIG[form.item.unit] ? (
                <div><label htmlFor="stock-unit" className="dx-label">Unit</label>
                  <select id="stock-unit" value={form.big ? 'big' : 'small'} onChange={(e) => setForm({ ...form, big: e.target.value === 'big' })} className="dx-input"><option value="big">{BIG[form.item.unit]}</option><option value="small">{form.item.unit}</option></select></div>
              ) : <p className="min-h-14 flex items-center dx-text text-soft">pieces</p>}
            </div>
            {waste && <div className="mt-5"><p className="dx-text mb-3">Why?</p><Chips label="Why?" value={form.cause} onChange={(cause) => setForm({ ...form, cause })} options={CAUSES.map((cause) => [cause, cause])} /></div>}
            <Answer no="Back" yes={waste ? 'Record waste' : 'Save count'} busy={busy} disabled={waste && !form.cause} onNo={() => setForm(null)} />
          </form>
        )}
      </Sheet>
    </>
  );
};

export default Stock;
