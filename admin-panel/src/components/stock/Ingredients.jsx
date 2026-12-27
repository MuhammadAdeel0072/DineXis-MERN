import { useState } from 'react';
import { Search } from 'lucide-react';
import api from '../../services/api';
import Dialog from '../Dialog';
import Pager from '../Pager';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { money, personName } from '../../utils/moneyText';
import { AddIngredient, AmountInput, Field, LoadError, Loading } from './parts';
import { amountText, CAUSES, emptyAmount, fromAmount, newKey, priceOf, priceUnit, toAmount, UNIT_KINDS } from '../../utils/stockText';

const TYPES = { opening: 'First amount', received: 'Delivered', undone: 'Delivery cancelled', used: 'Used in dishes', returned: 'Order cancelled', waste: 'Wasted', count: 'Counted' };

const NewIngredient = ({ busy, onSave }) => {
  const [form, setForm] = useState({ name: '', unit: 'g', quantity: emptyAmount(), cost: '', lowAt: emptyAmount() });
  const set = (change) => setForm({ ...form, ...change });
  const submit = (event) => {
    event.preventDefault();
    onSave({
      name: form.name, unit: form.unit,
      ...(form.quantity.text && { quantity: fromAmount(form.quantity, form.unit) }), ...(form.cost !== '' && { cost: Number(form.cost) }),
      ...(form.lowAt.text && { lowAt: fromAmount(form.lowAt, form.unit) }),
    });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field id="ing-name" label="Name"><input id="ing-name" data-autofocus required maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} className="dx-input" /></Field>
      <Field id="ing-unit" label="Measured by" hint="This cannot be changed later.">
        <select id="ing-unit" value={form.unit} onChange={(e) => set({ unit: e.target.value })} className="dx-input">{UNIT_KINDS.map(([unit, text]) => <option key={unit} value={unit}>{text}</option>)}</select></Field>
      <Field id="ing-quantity" label="How much is there now? (optional)"><AmountInput id="ing-quantity" unit={form.unit} value={form.quantity} onChange={(quantity) => set({ quantity })} zero /></Field>
      {Number(form.quantity.text) > 0 && <Field id="ing-cost" label="What did that amount cost? (Rs., optional)" hint="Leave empty if you do not know. The next delivery sets the price."><input id="ing-cost" type="number" min="0" step="0.01" value={form.cost} onChange={(e) => set({ cost: e.target.value })} className="dx-input" /></Field>}
      <Field id="ing-low" label="Warn when this much is left (optional)"><AmountInput id="ing-low" unit={form.unit} value={form.lowAt} onChange={(lowAt) => set({ lowAt })} zero /></Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Add ingredient'}</button>
    </form>
  );
};

const EditIngredient = ({ item, busy, onSave }) => {
  const [name, setName] = useState(item.name);
  const [lowAt, setLowAt] = useState(item.lowAt === null ? emptyAmount() : toAmount(item.lowAt, item.unit));
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ name, lowAt: lowAt.text === '' ? null : fromAmount(lowAt, item.unit) }); }} className="space-y-4">
      <Field id="edit-name" label="Name"><input id="edit-name" data-autofocus required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="dx-input" /></Field>
      <Field id="edit-low" label="Warn when this much is left" hint="Leave empty for no warning."><AmountInput id="edit-low" unit={item.unit} value={lowAt} onChange={setLowAt} zero /></Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" disabled={busy} onClick={() => onSave({ inUse: !item.inUse })} className="dx-btn-ghost w-full">{item.inUse ? 'We no longer use this' : 'Use this again'}</button>
    </form>
  );
};

const Waste = ({ ingredients, first, busy, onSave }) => {
  const usable = ingredients.filter((i) => i.inUse);
  const [form, setForm] = useState({ ingredient: first || '', quantity: emptyAmount(), cause: '', note: '' });
  const [requestId] = useState(newKey);
  const item = usable.find((i) => i._id === form.ingredient);
  const set = (change) => setForm({ ...form, ...change });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ ingredient: form.ingredient, quantity: fromAmount(form.quantity, item.unit), cause: form.cause, note: form.note, requestId }); }} className="space-y-4">
      <Field id="waste-item" label="What was thrown away?">
        <select id="waste-item" required value={form.ingredient} onChange={(e) => set({ ingredient: e.target.value })} className="dx-input"><option value="">Choose</option>{usable.map((i) => <option key={i._id} value={i._id}>{i.name}</option>)}</select></Field>
      {item && <Field id="waste-quantity" label="How much?" hint={`${amountText(item.quantity, item.unit)} on record`}><AmountInput id="waste-quantity" unit={item.unit} value={form.quantity} onChange={(quantity) => set({ quantity })} required /></Field>}
      <Field id="waste-cause" label="Why?"><select id="waste-cause" required value={form.cause} onChange={(e) => set({ cause: e.target.value })} className="dx-input"><option value="">Choose</option>{CAUSES.map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field id="waste-note" label="Note (optional)"><input id="waste-note" maxLength={300} value={form.note} onChange={(e) => set({ note: e.target.value })} className="dx-input" /></Field>
      <button type="submit" disabled={busy || !item} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Record waste'}</button>
    </form>
  );
};

/** Count some shelves. What should be there is not shown until it is saved. */
const Count = ({ ingredients, busy, onSave }) => {
  const [lines, setLines] = useState([]);
  const [note, setNote] = useState('');
  const [requestId] = useState(newKey);
  const change = (id, quantity) => setLines(lines.map((l) => (l.item._id === id ? { ...l, quantity } : l)));
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ lines: lines.map((l) => ({ ingredient: l.item._id, quantity: fromAmount(l.quantity, l.item.unit) })), note, requestId }); }} className="space-y-4">
      <p className="text-sm text-muted">Count the costly ones often. You see what should have been there after you save.</p>
      <ul className="space-y-3">
        {lines.map(({ item, quantity }) => (
          <li key={item._id}>
            <div className="flex justify-between gap-3"><label htmlFor={`count-${item._id}`} className="dx-label">{item.name}</label>
              <button type="button" onClick={() => setLines(lines.filter((l) => l.item !== item))} aria-label={`Do not count ${item.name}`} className="text-xs text-muted underline min-h-[24px]">Remove</button></div>
            <AmountInput id={`count-${item._id}`} label={item.name} unit={item.unit} value={quantity} onChange={(q) => change(item._id, q)} required zero />
          </li>
        ))}
      </ul>
      <AddIngredient ingredients={ingredients} chosen={lines.map((l) => l.item._id)} onAdd={(item) => setLines([...lines, { item, quantity: emptyAmount() }])} />
      <Field id="count-note" label="Note (optional)"><input id="count-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="dx-input" /></Field>
      <button type="submit" disabled={busy || !lines.length} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save the count'}</button>
    </form>
  );
};

export const CountResult = ({ count }) => (
  <ul className="divide-y divide-white/5">
    {count.lines.map((l) => (
      <li key={l.ingredient} className="py-3 flex justify-between gap-4 text-sm">
        <div className="min-w-0"><p className="text-soft-white font-semibold break-words">{l.name}</p><p className="text-muted">Should be {amountText(l.expected, l.unit)}, counted {amountText(l.counted, l.unit)}</p></div>
        <div className="text-right shrink-0"><p className={`font-bold ${l.difference < 0 ? 'text-error' : l.difference > 0 ? 'text-gold' : 'text-success'}`}>{l.difference === 0 ? 'Matches' : `${amountText(Math.abs(l.difference), l.unit)} ${l.difference < 0 ? 'missing' : 'extra'}`}</p>
          {l.difference !== 0 && <p className="text-muted">{l.value === null ? 'Price not known' : money(Math.abs(l.value))}</p>}</div>
      </li>
    ))}
  </ul>
);

const History = ({ item }) => {
  const [page, setPage] = useState(1);
  const moves = useLoad(`/stock/movements?ingredient=${item._id}&page=${page}&limit=20`);
  const bought = useLoad(`/stock/ingredients/${item._id}`);
  return (
    <div className="space-y-6">
      <LoadError error={moves.error || bought.error} load={() => { moves.load(); bought.load(); }} />
      {bought.data?.prices.length > 0 && (
        <section><h3 className="dx-label">What it cost</h3>
          <ul className="divide-y divide-white/5">{bought.data.prices.map((p, i) => <li key={i} className="py-2 flex justify-between gap-4 text-sm"><span className="text-muted min-w-0 break-words">{new Date(p.at).toLocaleDateString()}, {p.supplier}, {amountText(p.quantity, item.unit)}</span><span className="text-soft-white font-semibold whitespace-nowrap">{money(priceOf(p.price, item.unit))} {priceUnit(item.unit)}</span></li>)}</ul></section>
      )}
      <section><h3 className="dx-label">What changed</h3>
        {!moves.data ? !moves.error && <Loading /> : moves.data.movements.length === 0 ? <p className="dx-empty">Nothing recorded yet.</p> : (
          <>
            <ul className="divide-y divide-white/5">{moves.data.movements.map((m) => (
              <li key={m._id} className="py-3 flex justify-between gap-4 text-sm">
                <div className="min-w-0"><p className="text-soft-white font-semibold break-words">{TYPES[m.type]}{m.order?.orderNumber ? ` #${m.order.orderNumber}` : ''}{m.cause ? `: ${m.cause.toLowerCase()}` : ''}{m.type === 'waste' && !m.change ? ` (${amountText(m.quantity, m.unit)}, already cooked)` : ''}</p>
                  {m.reason && <p className="text-muted break-words">{m.reason}</p>}<p className="text-xs text-muted">{new Date(m.createdAt).toLocaleString()}{m.by ? `, ${personName(m.by)}` : ''}</p></div>
                <div className="text-right shrink-0"><p className={`font-bold ${m.change < 0 ? 'text-error' : m.change > 0 ? 'text-success' : 'text-muted'}`}>{m.change > 0 ? '+' : ''}{amountText(m.change, m.unit)}</p><p className="text-xs text-muted">{amountText(m.balanceAfter, m.unit)} left</p></div>
              </li>
            ))}</ul>
            <Pager page={moves.data.page} pages={moves.data.pages} total={moves.data.total} onPage={setPage} />
          </>
        )}</section>
    </div>
  );
};

/** What the kitchen cooks with: how much there is and what it is worth. */
const Ingredients = () => {
  const { data, error, load } = useLoad('/stock/ingredients', 'Ingredients could not be loaded.');
  const { busy, save } = useSave();
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('used');
  const [open, setOpen] = useState(null); // { kind, item }
  const close = () => setOpen(null);
  const saved = () => { close(); load(); };
  const all = data?.ingredients || [];
  const low = all.filter((i) => i.inUse && i.isLow);
  const shown = all.filter((i) => (show === 'away' ? !i.inUse : i.inUse && (show !== 'low' || i.isLow)) && i.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>{data && <><p className="text-sm text-muted">Worth of what is in stock</p><p className="text-2xl font-bold text-gold">{money(data.totalValue)}</p>
          {all.some((i) => i.inUse && i.quantity > 0 && i.value === null) && <p className="text-xs text-muted">Without ingredients whose price is not known.</p>}</>}</div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!all.length} onClick={() => setOpen({ kind: 'waste' })} className="dx-btn-ghost">Record waste</button>
          <button type="button" disabled={!all.length} onClick={() => setOpen({ kind: 'count' })} className="dx-btn-ghost">Count stock</button>
          <button type="button" onClick={() => setOpen({ kind: 'new' })} className="dx-btn-primary">Add ingredient</button>
        </div>
      </div>
      <LoadError error={error} load={load} />
      {low.length > 0 && <p role="status" className="px-5 py-4 rounded-2xl border border-gold/30 bg-gold/10 text-sm text-soft-white"><strong>Running low:</strong> {low.map((i) => `${i.name} (${amountText(i.quantity, i.unit)})`).join(', ')}</p>}
      {!data ? !error && <Loading /> : all.length === 0 ? (
        <p className="dx-empty">Start with the few ingredients that cost the most, such as meat, oil and cheese.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[14rem]"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
              <input type="search" aria-label="Search ingredients" placeholder="Search ingredients" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input !pl-10" /></div>
            <select aria-label="Which ingredients" value={show} onChange={(e) => setShow(e.target.value)} className="dx-input !w-auto"><option value="used">All in use</option><option value="low">Running low</option><option value="away">No longer used</option></select>
          </div>
          <ul className="glass rounded-3xl border border-white/5 divide-y divide-white/5">
            {shown.length === 0 && <li className="dx-empty">No ingredients match.</li>}
            {shown.map((i) => (
              <li key={i._id} aria-label={i.name} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div className="min-w-0 flex-1 basis-48"><p className="font-bold text-soft-white break-words">{i.name}</p>
                  <p className="text-sm text-muted">{i.averageCost === null ? 'Price not known' : `${money(priceOf(i.averageCost, i.unit))} ${priceUnit(i.unit)} on average`}{i.lastPrice !== null && `, last ${money(priceOf(i.lastPrice, i.unit))} from ${i.lastSupplier}`}</p></div>
                <div className="sm:text-right"><p className={`font-bold text-lg ${i.quantity < 0 ? 'text-error' : 'text-soft-white'}`}>{amountText(i.quantity, i.unit)} {i.isLow && <span className="dx-badge dx-badge-warning ml-1">Low</span>}</p>
                  <p className="text-sm text-muted">{i.quantity < 0 ? 'More was used than recorded. Count it.' : i.value !== null && money(i.value)}</p></div>
                <div className="flex gap-2"><button type="button" onClick={() => setOpen({ kind: 'history', item: i })} aria-label={`History of ${i.name}`} className="dx-btn-ghost text-xs">History</button><button type="button" onClick={() => setOpen({ kind: 'edit', item: i })} aria-label={`Change ${i.name}`} className="dx-btn-ghost text-xs">Change</button></div>
              </li>
            ))}
          </ul>
        </>
      )}
      {open?.kind === 'new' && <Dialog title="Add an ingredient" onClose={close}><NewIngredient busy={busy} onSave={(body) => save(() => api.post('/stock/ingredients', body), `${body.name} added`, saved)} /></Dialog>}
      {open?.kind === 'edit' && <Dialog title={`Change ${open.item.name}`} onClose={close}><EditIngredient item={open.item} busy={busy} onSave={(body) => save(() => api.put(`/stock/ingredients/${open.item._id}`, body), 'Saved', saved)} /></Dialog>}
      {open?.kind === 'waste' && <Dialog title="Record waste" onClose={close}><Waste ingredients={all} busy={busy} onSave={(body) => save(() => api.post('/stock/waste', body), 'Waste recorded', saved)} /></Dialog>}
      {open?.kind === 'count' && <Dialog title="Count stock" onClose={close}><Count ingredients={all} busy={busy} onSave={(body) => save(() => api.post('/stock/counts', body), 'Count saved', ({ data: count }) => { setOpen({ kind: 'counted', count }); load(); })} /></Dialog>}
      {open?.kind === 'counted' && <Dialog title="Result of the count" onClose={close}><CountResult count={open.count} /><button type="button" onClick={close} className="dx-btn-primary w-full mt-4">Done</button></Dialog>}
      {open?.kind === 'history' && <Dialog wide title={open.item.name} onClose={close}><History item={open.item} /></Dialog>}
    </div>
  );
};

export default Ingredients;
