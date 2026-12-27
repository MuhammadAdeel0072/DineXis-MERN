import { useState } from 'react';
import { Search } from 'lucide-react';
import Dialog from './Dialog';
import { rupees } from '../utils/orderText';
import { notSold } from '../utils/cartLines';

const needsChoice = (product) => product.variants?.length > 0 || product.variationGroups?.length > 0;

/** Size and choices of one dish. The server checks them and works out the price. */
const ChoiceForm = ({ product, onDone }) => {
  const sizes = product.variants || [];
  const [variantName, setVariantName] = useState(sizes.length === 1 ? sizes[0].name : '');
  const [chosen, setChosen] = useState({}); // group name: [option names]
  const groups = product.variationGroups || [];

  const toggle = (group, name) => setChosen((old) => {
    const now = old[group.name] || [];
    if (now.includes(name)) return { ...old, [group.name]: now.filter((n) => n !== name) };
    return { ...old, [group.name]: group.type === 'multiple' ? [...now, name] : [name] };
  });
  const pick = (extra) => onDone({ product, selectedOptions: [], ...extra });
  const missing = [sizes.length && !variantName && 'a size', ...groups.filter((g) => g.required && !chosen[g.name]?.length).map((g) => g.name)].filter(Boolean);

  // Only sizes: one tap is enough.
  if (!groups.length) {
    return (
      <div className="grid gap-3">
        {sizes.map((v) => <button key={v.name} type="button" onClick={() => pick({ variantName: v.name })} className="dx-btn-ghost justify-between">{v.name}<span className="text-gold">{rupees(v.price)}</span></button>)}
      </div>
    );
  }
  const optionClass = (on) => `min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold border text-left disabled:opacity-40 ${on ? 'bg-gold text-charcoal border-gold' : 'text-soft-white border-white/10'}`;
  return (
    <div className="space-y-5">
      {sizes.length > 0 && (
        <fieldset>
          <legend className="dx-label">Size</legend>
          <div className="flex flex-wrap gap-2">
            {sizes.map((v) => <button key={v.name} type="button" aria-pressed={variantName === v.name} onClick={() => setVariantName(v.name)} className={optionClass(variantName === v.name)}>{v.name}, {rupees(v.price)}</button>)}
          </div>
        </fieldset>
      )}
      {groups.map((group) => (
        <fieldset key={group.name}>
          <legend className="dx-label">{group.name}<span className="normal-case tracking-normal text-muted"> ({group.required ? 'required' : 'optional'}{group.type === 'multiple' ? ', several possible' : ''})</span></legend>
          <div className="flex flex-wrap gap-2">
            {group.options.map((option) => {
              const on = Boolean(chosen[group.name]?.includes(option.name));
              return (
                <button key={option.name} type="button" disabled={option.isAvailable === false} aria-pressed={on} onClick={() => toggle(group, option.name)} className={optionClass(on)}>
                  {option.name}{option.isAvailable === false ? ', sold out' : option.price > 0 ? `, +${rupees(option.price)}` : ''}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      {missing.length > 0 && <p className="text-sm text-muted">Still to choose: {missing.join(', ')}</p>}
      <button
        type="button"
        disabled={missing.length > 0}
        onClick={() => pick({
          variantName: variantName || undefined,
          selectedOptions: groups.flatMap((g) => (chosen[g.name] || []).map((optionName) => ({ groupName: g.name, optionName }))),
        })}
        className="dx-btn-primary w-full disabled:opacity-40"
      >Add to order</button>
    </div>
  );
};

/** The menu as buttons. Enter in the search box adds the dish with that code. */
const DishPicker = ({ products, failed, onAdd }) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [picking, setPicking] = useState(null);

  const text = search.trim().toLowerCase();
  const categories = [...new Set((products || []).map((p) => p.category))].sort();
  const shown = (products || []).filter((p) => (!category || p.category === category) && (p.name.toLowerCase().includes(text) || p.code?.toLowerCase().startsWith(text)));
  const start = (product) => (needsChoice(product) ? setPicking(product) : onAdd({ product }));

  const onKeyDown = (event) => {
    if (event.key !== 'Enter' || !text) return;
    event.preventDefault();
    const found = products?.find((p) => p.code?.toLowerCase() === text) || (shown.length === 1 ? shown[0] : null);
    if (!found || notSold(found)) return;
    setSearch('');
    start(found);
  };

  return (
    <section aria-label="Menu" className="space-y-4 min-w-0">
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[12rem]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
          <input type="search" aria-label="Search dishes" placeholder="Name, or code and Enter" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={onKeyDown} className="dx-input !pl-10" />
        </div>
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="dx-input !w-auto">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {!products ? (!failed && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading menu…</span></div>) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {shown.length === 0 && <p className="dx-empty col-span-full">No dishes match.</p>}
          {shown.map((p) => (
            <button key={p._id} type="button" disabled={Boolean(notSold(p))} onClick={() => start(p)} className="glass rounded-2xl border border-white/10 p-4 text-left min-h-[88px] hover:border-gold/40 disabled:opacity-40 disabled:cursor-not-allowed">
              <span className="block font-bold text-soft-white break-words">{p.name}{p.code && <span className="text-muted font-normal"> {p.code}</span>}</span>
              <span className="block text-sm text-gold">{notSold(p) || (p.variants?.length ? 'Choose a size' : rupees(p.price))}</span>
            </button>
          ))}
        </div>
      )}
      {picking && (
        <Dialog title={picking.variationGroups?.length ? picking.name : `${picking.name}: which size?`} onClose={() => setPicking(null)}>
          <ChoiceForm product={picking} onDone={(line) => { setPicking(null); onAdd(line); }} />
        </Dialog>
      )}
    </section>
  );
};

export default DishPicker;
