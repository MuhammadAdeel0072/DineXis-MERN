import { useState } from 'react';
import { Search } from 'lucide-react';
import api from '../../services/api';
import Dialog from '../Dialog';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { money } from '../../utils/moneyText';
import { AddIngredient, AmountInput, LoadError, Loading } from './parts';
import { amountText, emptyAmount, fromAmount, toAmount } from '../../utils/stockText';

const partName = (part) => part.size || (part.option ? `${part.group}: ${part.option}` : 'One portion');

const Editor = ({ dish, ingredients, busy, onSave }) => {
  const [parts, setParts] = useState(() => dish.parts.map((p) => ({ ...p, lines: p.lines.map((l) => ({ ...l, amount: toAmount(l.quantity, l.unit) })) })));
  const change = (index, lines) => setParts(parts.map((p, i) => (i === index ? { ...p, lines } : p)));
  const submit = (event) => {
    event.preventDefault();
    onSave(parts.map(({ size, group, option, lines }) => ({ size, group, option, lines: lines.map((l) => ({ ingredient: l.ingredient, quantity: fromAmount(l.amount, l.unit) })) })));
  };
  return (
    <form onSubmit={submit} className="space-y-6">
      {parts.map((part, index) => (
        <fieldset key={partName(part)} className="space-y-3">
          <legend className="font-bold text-soft-white mb-2">{partName(part)}{part.option && <span className="font-normal text-sm text-muted"> (on top of the dish)</span>}</legend>
          {part.lines.map((line) => (
            <div key={line.ingredient} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_14rem_auto] items-center gap-2">
              <span className="text-sm text-soft-white break-words min-w-0">{line.name}</span>
              <div className="row-start-2 col-span-2 sm:row-start-auto sm:col-span-1"><AmountInput label={line.name} unit={line.unit} value={line.amount} required onChange={(amount) => change(index, part.lines.map((l) => (l === line ? { ...l, amount } : l)))} /></div>
              <button type="button" onClick={() => change(index, part.lines.filter((l) => l !== line))} aria-label={`Remove ${line.name} from ${partName(part)}`} className="dx-btn-ghost text-xs">Remove</button>
            </div>
          ))}
          <AddIngredient label={`Add to ${partName(part)}`} ingredients={ingredients} chosen={part.lines.map((l) => l.ingredient)} onAdd={(i) => change(index, [...part.lines, { ingredient: i._id, name: i.name, unit: i.unit, amount: emptyAmount(false) }])} />
        </fieldset>
      ))}
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save recipe'}</button>
    </form>
  );
};

/** What one portion of each dish takes. Dishes without a recipe take nothing. */
const Recipes = () => {
  const { data, error, load } = useLoad('/stock/recipes', 'Recipes could not be loaded.');
  const stock = useLoad('/stock/ingredients');
  const { busy, save } = useSave();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const dishes = data?.dishes || [];
  const filled = (d) => d.parts.filter((p) => p.lines.length);
  const shown = dishes.filter((d) => `${d.name} ${d.category}`.toLowerCase().includes(search.trim().toLowerCase()));
  const noStock = stock.data && !stock.data.ingredients.some((i) => i.inUse);
  return (
    <div className="space-y-6">
      <p className="text-muted text-sm max-w-prose">Each dish that is sent to the kitchen takes its recipe from the stock. {data && `${dishes.filter((d) => filled(d).length).length} of ${dishes.length} dishes have a recipe. The best sellers matter most.`}</p>
      <LoadError error={error || stock.error} load={() => { load(); stock.load(); }} />
      {noStock && <p role="status" className="px-5 py-4 rounded-2xl border border-gold/30 bg-gold/10 text-sm text-soft-white">Add your ingredients first. Then you can enter recipes here.</p>}
      {!data ? !error && <Loading /> : (
        <>
          <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
            <input type="search" aria-label="Search dishes" placeholder="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input !pl-10" /></div>
          <ul className="glass rounded-3xl border border-white/5 divide-y divide-white/5">
            {shown.length === 0 && <li className="dx-empty">No dishes match.</li>}
            {shown.map((d) => (
              <li key={d.product} aria-label={d.name} className="p-4 sm:px-6 flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 basis-60"><p className="font-bold text-soft-white break-words">{d.name}</p>
                  {filled(d).length === 0 && <p className="text-sm text-muted">No recipe yet</p>}
                  {filled(d).map((p) => <p key={partName(p)} className="text-sm text-muted break-words">{d.parts.length > 1 && <span className="text-soft-white">{partName(p)}: </span>}{p.lines.map((l) => `${amountText(l.quantity, l.unit)} ${l.name}`).join(', ')}{'cost' in p && <span className="text-gold"> {p.cost === null ? '(cost not known)' : money(p.cost)}</span>}</p>)}
                </div>
                <button type="button" disabled={!stock.data || noStock} onClick={() => setEditing(d)} aria-label={`${filled(d).length ? 'Change' : 'Add'} the recipe of ${d.name}`} className="dx-btn-ghost text-xs">{filled(d).length ? 'Change' : 'Add recipe'}</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {editing && <Dialog wide title={`Recipe of ${editing.name}`} onClose={() => setEditing(null)}><Editor dish={editing} ingredients={stock.data.ingredients} busy={busy} onSave={(parts) => save(() => api.put(`/stock/recipes/${editing.product}`, { parts }), 'Recipe saved', () => { setEditing(null); load(); })} /></Dialog>}
    </div>
  );
};

export default Recipes;
