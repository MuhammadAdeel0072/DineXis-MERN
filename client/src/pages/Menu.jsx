import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { Dishes, DishesLoading } from '../components/Dish';
import Dropdown from '../components/Dropdown';
import { BagLink } from '../components/Navbar';
import { Empty, Notice, PageHead } from '../components/ui';
import { QUICK, dealFor, isQuick, readyIn, startPrice, useMenu } from '../hooks/useMenu';

const MOODS = { hungry: 'Very hungry', quick: 'Quick snack', budget: 'Budget meal', premium: 'Premium dinner' };
const priceOf = (deals, p) => startPrice(p, dealFor(deals, p)).price;
const SORTS = {
  popular: ['Most popular', (a, b) => Number(b.isBestSeller) - Number(a.isBestSeller)],
  low: ['Price: low to high', (a, b, deals) => priceOf(deals, a) - priceOf(deals, b)],
  high: ['Price: high to low', (a, b, deals) => priceOf(deals, b) - priceOf(deals, a)],
  fast: ['Ready soonest', (a, b) => (readyIn(a) || Infinity) - (readyIn(b) || Infinity)],
};
const plural = (n) => `${n} ${n === 1 ? 'dish' : 'dishes'}`;
const capital = (name) => name.charAt(0).toUpperCase() + name.slice(1);

const Menu = () => {
  // What is chosen stays in the address, so coming back from a dish keeps it.
  const [params, setParams] = useSearchParams();
  const choose = (key, value) => setParams((old) => { if (value) old.set(key, value); else old.delete(key); return old; }, { replace: true });
  const mood = MOODS[params.get('mood')] ? params.get('mood') : '';
  const { products, categories, deals, loading, failed, reload } = useMenu(mood);
  const [text, setText] = useState('');
  const field = useRef(null);
  const asked = params.has('search');
  useEffect(() => { if (asked) field.current?.focus(); }, [asked]);

  // Only categories that have a dish, in the order the restaurant gave them.
  const inCategory = (name) => products.filter((p) => (name === 'Deals' ? dealFor(deals, p) : p.category === name));
  const names = [...new Set([...categories, ...products.map((p) => p.category)])].filter((name) => name && name !== 'Deals');
  const options = [{ value: '', label: 'All dishes', count: products.length }, ...[...names, 'Deals'].map((name) => ({ value: name, label: capital(name), count: inCategory(name).length })).filter((o) => o.count > 0)];
  const category = options.some((o) => o.value === params.get('category')) ? params.get('category') : '';
  const sort = Object.hasOwn(SORTS, params.get('sort') || '') ? params.get('sort') : 'popular';
  const filters = [['veg', 'Vegetarian', (p) => p.isVegetarian], ['quick', `${QUICK} min or less`, isQuick]].filter(([, , fits]) => products.some(fits));
  const chosen = filters.filter(([key]) => params.has(key));

  const wanted = text.trim().toLowerCase();
  const found = (category ? inCategory(category) : [...products])
    .filter((p) => !wanted || p.name.toLowerCase().includes(wanted) || p.description?.toLowerCase().includes(wanted))
    .filter((p) => chosen.every(([, , fits]) => fits(p)))
    .sort((a, b) => SORTS[sort][1](a, b, deals));
  const narrowed = Boolean(wanted || category || chosen.length);
  const clear = () => { setText(''); setParams(mood ? { mood } : {}, { replace: true }); };

  return (
    <div className="dx-wide pb-10">
      <PageHead title={mood ? MOODS[mood] : 'Menu'} back={Boolean(mood)} className="!pb-4 md:!pb-6"><span className="md:hidden"><BagLink /></span></PageHead>
      {mood && <button type="button" onClick={() => setParams({})} className="dx-link -mt-3 mb-2">Show the whole menu</button>}
      <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,1fr)_250px_230px] gap-3">
        <div className="relative col-span-2 lg:col-span-1">
          <label htmlFor="menu-search" className="sr-only">Search food or drinks</label>
          <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 pointer-events-none" aria-hidden="true" />
          <input ref={field} id="menu-search" type="search" enterKeyHint="search" placeholder="Search food or drinks" value={text} onChange={(e) => setText(e.target.value)} className="dx-input min-h-[58px] pl-13 pr-12 [&::-webkit-search-cancel-button]:hidden" />
          {text && <button type="button" onClick={() => { setText(''); field.current?.focus(); }} aria-label="Clear the search" className="dx-touch absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-full"><X className="w-5 h-5" aria-hidden="true" /></button>}
        </div>
        <Dropdown label="Category" value={category} options={options} onChange={(value) => choose('category', value)} />
        <Dropdown label="Sort by" align="right" value={sort} options={Object.entries(SORTS).map(([value, [label]]) => ({ value, label }))} onChange={(value) => choose('sort', value === 'popular' ? '' : value)} />
      </div>
      <div className="flex flex-wrap items-center gap-2 min-h-[44px] mt-3 mb-4 md:mb-5">
        <p role="status" className="text-[15px] text-soft mr-2">{loading || failed ? '' : plural(found.length)}</p>
        {filters.map(([key, label]) => <button key={key} type="button" aria-pressed={params.has(key)} onClick={() => choose(key, params.has(key) ? '' : '1')} className="dx-chip">{label}</button>)}
        {narrowed && found.length > 0 && <button type="button" onClick={clear} className="dx-link ml-auto">Clear</button>}
      </div>
      {loading ? <DishesLoading />
        : failed ? <Notice kind="error" title="The menu could not be loaded" action={<button type="button" onClick={reload} className="dx-btn-ghost dx-small">Try again</button>}>Check your connection.</Notice>
          : found.length ? <Dishes products={found} deals={deals} />
            : <Empty icon={Search} title="No dishes found" action={<button type="button" onClick={clear} className="dx-btn-ghost">Clear search and filters</button>}>Try another word or category.</Empty>}
    </div>
  );
};

export default Menu;
