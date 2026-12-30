import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import api from '../../services/api';
import Dialog from '../Dialog';
import Pager from '../Pager';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { money, personName } from '../../utils/moneyText';
import { Chips, Rows } from '../ui';
import { AddIngredient, AmountInput, Field, LoadError, Loading, SearchBox, StockHead } from './parts';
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

export const Waste = ({ ingredients, first, busy, onSave }) => {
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
const Count = ({ ingredients, first, busy, onSave }) => {
  const [lines, setLines] = useState(first ? [{ item: first, quantity: emptyAmount() }] : []);
  const [note, setNote] = useState('');
  const [requestId] = useState(newKey);
  const change = (id, quantity) => setLines(lines.map((l) => (l.item._id === id ? { ...l, quantity } : l)));
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ lines: lines.map((l) => ({ ingredient: l.item._id, quantity: fromAmount(l.quantity, l.item.unit) })), note, requestId }); }} className="space-y-4">
      <p className="text-sm text-soft">Count the costly ones often. You see what should have been there after you save.</p>
      <ul className="space-y-3">
        {lines.map(({ item, quantity }) => (
          <li key={item._id}>
            <div className="flex justify-between gap-3"><label htmlFor={`count-${item._id}`} className="dx-label">{item.name}</label>
              <button type="button" onClick={() => setLines(lines.filter((l) => l.item !== item))} aria-label={`Do not count ${item.name}`} className="dx-link">Remove</button></div>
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
  <ul className="divide-y divide-line">
    {count.lines.map((l) => (
      <li key={l.ingredient} className="py-3 flex justify-between gap-4 text-sm">
        <div className="min-w-0"><p className="text-ink font-semibold break-words">{l.name}</p><p className="text-soft">Should be {amountText(l.expected, l.unit)}, counted {amountText(l.counted, l.unit)}</p></div>
        <div className="text-right shrink-0"><p className={`font-bold ${l.difference < 0 ? 'text-danger' : l.difference > 0 ? 'text-rust' : 'text-ok'}`}>{l.difference === 0 ? 'Matches' : `${amountText(Math.abs(l.difference), l.unit)} ${l.difference < 0 ? 'missing' : 'extra'}`}</p>
          {l.difference !== 0 && <p className="text-soft">{l.value === null ? 'Price not known' : money(Math.abs(l.value))}</p>}</div>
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
          <ul className="divide-y divide-line">{bought.data.prices.map((p, i) => <li key={i} className="py-2 flex justify-between gap-4 text-sm"><span className="text-soft min-w-0 break-words">{new Date(p.at).toLocaleDateString()}, {p.supplier}, {amountText(p.quantity, item.unit)}</span><span className="text-ink font-semibold whitespace-nowrap">{money(priceOf(p.price, item.unit))} {priceUnit(item.unit)}</span></li>)}</ul></section>
      )}
      <section><h3 className="dx-label">What changed</h3>
        {!moves.data ? !moves.error && <Loading /> : moves.data.movements.length === 0 ? <p className="dx-empty">Nothing recorded yet.</p> : (
          <>
            <ul className="divide-y divide-line">{moves.data.movements.map((m) => (
              <li key={m._id} className="py-3 flex justify-between gap-4 text-sm">
                <div className="min-w-0"><p className="text-ink font-semibold break-words">{TYPES[m.type]}{m.order?.orderNumber ? ` #${m.order.orderNumber}` : ''}{m.cause ? `: ${m.cause.toLowerCase()}` : ''}{m.type === 'waste' && !m.change ? ` (${amountText(m.quantity, m.unit)}, already cooked)` : ''}</p>
                  {m.reason && <p className="text-soft break-words">{m.reason}</p>}<p className="text-[13px] text-soft">{new Date(m.createdAt).toLocaleString()}{m.by ? `, ${personName(m.by)}` : ''}</p></div>
                <div className="text-right shrink-0"><p className={`font-bold ${m.change < 0 ? 'text-danger' : m.change > 0 ? 'text-ok' : 'text-soft'}`}>{m.change > 0 ? '+' : ''}{amountText(m.change, m.unit)}</p><p className="text-[13px] text-soft">{amountText(m.balanceAfter, m.unit)} left</p></div>
              </li>
            ))}</ul>
            <Pager page={moves.data.page} pages={moves.data.pages} total={moves.data.total} onPage={setPage} />
          </>
        )}</section>
    </div>
  );
};

const FILTERS = [['used', 'All in use'], ['low', 'Running low'], ['away', 'No longer used']];
const levelOf = (i) => (i.quantity <= 0 ? ['error', i.quantity < 0 ? 'Count it' : 'None left'] : i.isLow ? ['warning', 'Low'] : ['success', 'Good']);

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
  const note = data && (
    <>
      <p role="status">{low.length ? `${low.length} running low: ${low.map((i) => `${i.name} (${amountText(i.quantity, i.unit)})`).join(', ')}` : all.length ? 'Nothing is running low' : ''}</p>
      {all.length > 0 && <p>Worth {money(data.totalValue)}{all.some((i) => i.inUse && i.quantity > 0 && i.value === null) && ', without ingredients whose price is not known'}</p>}
    </>
  );

  return (
    <>
      <StockHead tab="ingredients" title="Stock" note={note} actions={(
        <>
          <button type="button" disabled={!all.length} onClick={() => setOpen({ kind: 'waste' })} className="dx-btn-ghost">Record waste</button>
          <button type="button" disabled={!all.length} onClick={() => setOpen({ kind: 'count' })} className="dx-btn-ghost">Count stock</button>
          <button type="button" onClick={() => setOpen({ kind: 'new' })} className="dx-btn-primary"><Plus className="w-4 h-4" aria-hidden="true" />Add ingredient</button>
        </>
      )} />
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : all.length === 0 ? (
        <p className="dx-empty dx-card">Start with the few ingredients that cost the most, such as meat, oil and cheese.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3"><Chips label="Which ingredients" options={FILTERS} value={show} onChange={setShow} className="max-w-[calc(100%+2.5rem)]" /><SearchBox label="Search ingredients" value={search} onChange={setSearch} /></div>
          <Rows fit="l" label="Ingredients" cols="minmax(8rem,1fr) 5rem 5.5rem minmax(8rem,1fr) 6rem 6rem 13.5rem" head={['Ingredient', 'In stock>', 'Warn below>', 'Average price', 'Worth>', 'Status', '']} empty="No ingredients match."
            items={shown.map((i) => {
              const [tone, text] = levelOf(i);
              return {
                key: i._id, label: i.name, faded: !i.inUse,
                cells: [
                  <strong key="n">{i.name}</strong>, <span key="q" className={i.quantity < 0 ? 'text-danger' : ''}>{amountText(i.quantity, i.unit)}</span>, i.lowAt === null ? <span key="l" className="text-soft">None</span> : amountText(i.lowAt, i.unit),
                  <span key="p">{i.averageCost === null ? <span className="text-soft">Not known</span> : `${money(priceOf(i.averageCost, i.unit))} ${priceUnit(i.unit)}`}{i.lastPrice !== null && <span className="block text-[13px] text-soft">last {money(priceOf(i.lastPrice, i.unit))} from {i.lastSupplier}</span>}</span>,
                  i.value !== null && money(i.value), <span key="s" className={`dx-badge dx-badge-${tone}`}>{text}</span>,
                  <span key="b" className="flex flex-wrap items-center tabled:justify-end gap-x-3 gap-y-1">
                    <button type="button" onClick={() => setOpen({ kind: 'history', item: i })} aria-label={`History of ${i.name}`} className="dx-link">History</button><button type="button" onClick={() => setOpen({ kind: 'edit', item: i })} aria-label={`Change ${i.name}`} className="dx-link">Change</button>
                    {i.inUse && (i.isLow && i.quantity >= 0 ? <Link to="/stock?tab=buying" aria-label={`Buy ${i.name}`} className="dx-btn-ghost dx-small">Buy</Link> : <button type="button" onClick={() => setOpen({ kind: 'count', item: i })} aria-label={`Count ${i.name}`} className="dx-btn-ghost dx-small">Count</button>)}
                  </span>,
                ],
              };
            })} />
        </>
      )}
      {open?.kind === 'new' && <Dialog title="Add an ingredient" onClose={close}><NewIngredient busy={busy} onSave={(body) => save(() => api.post('/stock/ingredients', body), `${body.name} added`, saved)} /></Dialog>}
      {open?.kind === 'edit' && <Dialog title={`Change ${open.item.name}`} onClose={close}><EditIngredient item={open.item} busy={busy} onSave={(body) => save(() => api.put(`/stock/ingredients/${open.item._id}`, body), 'Saved', saved)} /></Dialog>}
      {open?.kind === 'waste' && <Dialog title="Record waste" onClose={close}><Waste ingredients={all} busy={busy} onSave={(body) => save(() => api.post('/stock/waste', body), 'Waste recorded', saved)} /></Dialog>}
      {open?.kind === 'count' && <Dialog title="Count stock" onClose={close}><Count ingredients={all} first={open.item} busy={busy} onSave={(body) => save(() => api.post('/stock/counts', body), 'Count saved', ({ data: count }) => { setOpen({ kind: 'counted', count }); load(); })} /></Dialog>}
      {open?.kind === 'counted' && <Dialog title="Result of the count" onClose={close}><CountResult count={open.count} /><button type="button" onClick={close} className="dx-btn-primary w-full mt-4">Done</button></Dialog>}
      {open?.kind === 'history' && <Dialog wide title={open.item.name} onClose={close}><History item={open.item} /></Dialog>}
    </>
  );
};

export default Ingredients;
