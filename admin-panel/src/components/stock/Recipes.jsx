import { useState } from 'react';
import api from '../../services/api';
import Dialog from '../Dialog';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { money } from '../../utils/moneyText';
import { Card, Notice, Pairs, Rows } from '../ui';
import { AddIngredient, AmountInput, LoadError, Loading, SearchBox, StockHead } from './parts';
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
          <legend className="font-bold text-ink mb-2">{partName(part)}{part.option && <span className="font-normal text-sm text-soft"> (on top of the dish)</span>}</legend>
          {part.lines.map((line) => (
            <div key={line.ingredient} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_14rem_auto] items-center gap-2">
              <span className="text-sm text-ink break-words min-w-0">{line.name}</span>
              <div className="row-start-2 col-span-2 sm:row-start-auto sm:col-span-1"><AmountInput label={line.name} unit={line.unit} value={line.amount} required onChange={(amount) => change(index, part.lines.map((l) => (l === line ? { ...l, amount } : l)))} /></div>
              <button type="button" onClick={() => change(index, part.lines.filter((l) => l !== line))} aria-label={`Remove ${line.name} from ${partName(part)}`} className="dx-btn-ghost dx-small">Remove</button>
            </div>
          ))}
          <AddIngredient label={`Add to ${partName(part)}`} ingredients={ingredients} chosen={part.lines.map((l) => l.ingredient)} onAdd={(i) => change(index, [...part.lines, { ingredient: i._id, name: i.name, unit: i.unit, amount: emptyAmount(false) }])} />
        </fieldset>
      ))}
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save recipe'}</button>
    </form>
  );
};

const share = (n) => `${Math.round(n * 100)}%`;
const unknown = <span className="text-soft">Not known</span>;

/** What one portion of each dish takes. Dishes without a recipe take nothing. */
const Recipes = () => {
  const { data, error, load } = useLoad('/stock/recipes', 'Recipes could not be loaded.');
  const stock = useLoad('/stock/ingredients');
  const products = useLoad('/products');
  const { busy, save } = useSave();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [chosen, setChosen] = useState('');
  const dishes = data?.dishes || [];
  const filled = (d) => d.parts.filter((p) => p.lines.length);
  const shown = dishes.filter((d) => `${d.name} ${d.category}`.toLowerCase().includes(search.trim().toLowerCase()));
  const noStock = stock.data && !stock.data.ingredients.some((i) => i.inUse);
  const ready = stock.data && !noStock;
  const priceOf = (dish, part) => {
    const product = (products.data || []).find((p) => p._id === dish.product);
    return part.option ? null : Number(part.size ? product?.variants?.find((v) => v.name === part.size)?.price : product?.price) || null;
  };
  // One line for a dish, or one for each of its sizes and choices that has a recipe.
  const lines = shown.flatMap((dish) => (filled(dish).length ? filled(dish).map((part) => ({ dish, part, name: [dish.name, dish.parts.length > 1 && partName(part)].filter(Boolean).join(', ') })) : [{ dish, name: dish.name }]));
  const costs = dishes.some((d) => d.parts.some((p) => 'cost' in p));
  const look = lines.find((l) => l.name === chosen && l.part) || lines.find((l) => l.part);
  const margin = ({ dish, part }) => { const price = priceOf(dish, part); return price && part.cost !== null ? share((price - part.cost) / price) : unknown; };
  return (
    <>
      <StockHead tab="recipes" title="Recipes" note={<>What each dish uses. Stock goes down when the dish is sent to the kitchen.{data && ` ${dishes.filter((d) => filled(d).length).length} of ${dishes.length} dishes have a recipe; the best sellers matter most.`}</>} />
      <LoadError error={error || stock.error} load={() => { load(); stock.load(); }} />
      {noStock && <Notice kind="info">Add your ingredients first. Then you can enter recipes here.</Notice>}
      {!data ? !error && <Loading /> : (
        <>
          <SearchBox label="Search dishes" value={search} onChange={setSearch} />
          <div className={`grid gap-5 items-start ${look ? 'xl:grid-cols-[minmax(0,1fr)_320px]' : ''}`}>
            <Rows fit="s" label="Recipes" cols={costs ? 'minmax(9rem,1fr) minmax(9rem,1.3fr) 6.5rem 5.5rem 6rem' : 'minmax(9rem,1fr) minmax(9rem,1.6fr) 6rem'} head={costs ? ['Dish', 'Ingredients', 'Cost>', 'Margin>', ''] : ['Dish', 'Ingredients', '']} empty="No dishes match."
              items={lines.map((line) => ({
                key: `${line.dish.product}${line.name}`, label: line.name,
                cells: [
                  line.part ? <button key="n" type="button" aria-pressed={look?.name === line.name} onClick={() => setChosen(line.name)} className="min-h-11 font-bold text-left dx-break hover:underline max-xl:pointer-events-none">{line.name}</button> : <strong key="n">{line.name}</strong>,
                  line.part ? <span key="i" className="text-soft">{line.part.lines.map((l) => `${amountText(l.quantity, l.unit)} ${l.name}`).join(', ')}</span> : <span key="i" className="dx-badge dx-badge-warning">No recipe yet</span>,
                  ...(costs ? (line.part ? [line.part.cost === null ? unknown : money(line.part.cost), line.part.option ? null : margin(line)] : [null, null]) : []),
                  <button key="b" type="button" disabled={!ready} onClick={() => setEditing(line.dish)} aria-label={`${line.part ? 'Change' : 'Add'} the recipe of ${line.name}`} className="dx-btn-ghost dx-small">{line.part ? 'Edit' : 'Add'}</button>,
                ],
              }))} />
            {look && (
              <Card title={look.name} className="max-xl:hidden">
                <Pairs rows={[...look.part.lines.map((l) => [l.name, amountText(l.quantity, l.unit)]), 'cost' in look.part && ['One portion', look.part.cost === null ? 'Not known' : money(look.part.cost), true]]} />
                <button type="button" disabled={!ready} onClick={() => setEditing(look.dish)} className="dx-btn-ghost w-full mt-5">Edit this recipe</button>
              </Card>
            )}
          </div>
        </>
      )}
      {editing && <Dialog wide title={`Recipe of ${editing.name}`} onClose={() => setEditing(null)}><Editor dish={editing} ingredients={stock.data.ingredients} busy={busy} onSave={(parts) => save(() => api.put(`/stock/recipes/${editing.product}`, { parts }), 'Recipe saved', () => { setEditing(null); load(); })} /></Dialog>}
    </>
  );
};

export default Recipes;
