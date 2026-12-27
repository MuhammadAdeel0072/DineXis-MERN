import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { AlertCircle, Search } from 'lucide-react';
import api from '../services/api';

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
    const [form, setForm] = useState(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get('/stock/ingredients');
            setItems(data.ingredients.filter((i) => i.inUse));
            setError('');
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load the stock.');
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
            toast.error(err.response?.data?.message || 'Could not save. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const shown = (items || []).filter((i) => i.name.toLowerCase().includes(search.trim().toLowerCase()));
    return (
        <div className="space-y-6 max-w-4xl mx-auto min-w-0">
            <h1 className="text-3xl sm:text-4xl font-serif font-black tracking-tighter">Stock</h1>
            {error && (
                <div className="dx-alert-error" role="alert">
                    <AlertCircle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
                    <p className="flex-1">{error}</p>
                    <button type="button" onClick={load} className="dx-btn dx-btn-primary">Retry</button>
                </div>
            )}
            <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted" aria-hidden="true" />
                <input type="search" aria-label="Search ingredients" placeholder="Search ingredients" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input pl-12 min-h-[52px]" />
            </div>
            {!items ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading stock…</span></div>) : shown.length === 0 ? (
                <p className="dx-empty">{items.length ? 'No ingredients match.' : 'A manager has not added any ingredients yet.'}</p>
            ) : (
                <ul className="divide-y divide-white/5 glass rounded-3xl border border-white/5">
                    {shown.map((item) => (
                        <li key={item._id} aria-label={item.name} className="p-4 sm:px-6 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="min-w-0">
                                    <p className="font-bold text-soft-white break-words">{item.name}</p>
                                    <p className={`text-sm ${item.isLow ? 'text-error font-bold' : 'text-muted'}`}>{amountText(item.quantity, item.unit)}{item.isLow ? ', running low' : ''}</p>
                                </div>
                                {form?.item._id !== item._id && (
                                    <div className="flex gap-2">
                                        <button type="button" onClick={() => setForm(newForm(item, 'waste'))} aria-label={`Waste ${item.name}`} className="dx-btn dx-btn-ghost min-h-[52px]">Waste</button>
                                        <button type="button" onClick={() => setForm(newForm(item, 'count'))} aria-label={`Count ${item.name}`} className="dx-btn dx-btn-ghost min-h-[52px]">Count</button>
                                    </div>
                                )}
                            </div>
                            {form?.item._id === item._id && (
                                <form onSubmit={save} className="space-y-4">
                                    <div>
                                        <label htmlFor="stock-amount" className="dx-label">{form.kind === 'waste' ? 'How much was thrown away?' : 'How much is there now?'}</label>
                                        <div className="flex gap-2">
                                            <input id="stock-amount" autoFocus type="number" inputMode="decimal" min={form.kind === 'waste' ? 0.001 : 0} step="any" required value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} className="dx-input min-h-[52px] min-w-0" />
                                            {BIG[item.unit] ? (
                                                <select aria-label="Unit" value={form.big ? 'big' : 'small'} onChange={(e) => setForm({ ...form, big: e.target.value === 'big' })} className="dx-input min-h-[52px] !w-24 shrink-0">
                                                    <option value="big">{BIG[item.unit]}</option><option value="small">{item.unit}</option>
                                                </select>
                                            ) : <span className="self-center text-muted">pieces</span>}
                                        </div>
                                    </div>
                                    {form.kind === 'waste' && (
                                        <fieldset><legend className="dx-label">Why?</legend>
                                            <div className="flex flex-wrap gap-2">
                                                {CAUSES.map((cause) => <button key={cause} type="button" aria-pressed={form.cause === cause} onClick={() => setForm({ ...form, cause })} className={`dx-btn min-h-[52px] ${form.cause === cause ? 'dx-btn-primary' : 'dx-btn-ghost'}`}>{cause}</button>)}
                                            </div>
                                        </fieldset>
                                    )}
                                    <div className="flex gap-2">
                                        <button type="button" onClick={() => setForm(null)} className="dx-btn dx-btn-ghost min-h-[52px] flex-1">Back</button>
                                        <button type="submit" disabled={busy || (form.kind === 'waste' && !form.cause)} className="dx-btn dx-btn-primary min-h-[52px] flex-1 disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
                                    </div>
                                </form>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

export default Stock;
