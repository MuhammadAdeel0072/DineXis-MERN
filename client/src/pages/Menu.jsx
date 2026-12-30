import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { Dishes, DishesLoading } from '../components/Dish';
import { BagLink } from '../components/Navbar';
import { Empty, Notice, PageHead, Toggle } from '../components/ui';
import { dealFor, startPrice, useMenu } from '../hooks/useMenu';

const MOODS = { hungry: 'Very hungry', quick: 'Quick snack', budget: 'Budget meal', premium: 'Premium dinner' };
const SORTS = {
  Popular: (a, b) => Number(b.isBestSeller) - Number(a.isBestSeller),
  Price: (a, b, deals) => startPrice(a, dealFor(deals, a)).price - startPrice(b, dealFor(deals, b)).price,
  Fastest: (a, b) => (a.preparationTime || Infinity) - (b.preparationTime || Infinity),
};
const plural = (n) => `${n} ${n === 1 ? 'dish' : 'dishes'}`;

const Menu = () => {
  const [params, setParams] = useSearchParams();
  const mood = MOODS[params.get('mood')] ? params.get('mood') : '';
  const { products, categories, deals, loading, failed, reload } = useMenu(mood);
  const [category, setCategory] = useState('All');
  const [text, setText] = useState('');
  const [filtering, setFiltering] = useState(false);
  const [vegetarian, setVegetarian] = useState(false);
  const [quick, setQuick] = useState(false);
  const [sort, setSort] = useState('Popular');
  const field = useRef(null);
  const asked = params.has('search');
  useEffect(() => { if (asked) field.current?.focus(); }, [asked]);

  const wanted = text.trim().toLowerCase();
  const found = products
    .filter((p) => category === 'All' || (category === 'Deals' ? dealFor(deals, p) : p.category === category))
    .filter((p) => !wanted || p.name.toLowerCase().includes(wanted) || p.description?.toLowerCase().includes(wanted))
    .filter((p) => (!vegetarian || p.isVegetarian) && (!quick || (p.preparationTime && p.preparationTime <= 15)))
    .sort((a, b) => SORTS[sort](a, b, deals));
  const narrowed = Boolean(wanted || vegetarian || quick);
  const clear = () => { setText(''); setCategory('All'); setVegetarian(false); setQuick(false); };
  const chips = ['All', ...categories.filter((c) => c !== 'Deals'), ...(deals.length ? ['Deals'] : [])];

  return (
    <div className="dx-wide pb-10">
      <PageHead title={mood ? MOODS[mood] : 'Menu'} back={Boolean(mood)} className="!pb-4 md:!pb-6"><span className="md:hidden"><BagLink /></span></PageHead>
      {mood && <button type="button" onClick={() => setParams({})} className="dx-link -mt-3 mb-2">Show the whole menu</button>}
      <div className="flex flex-col lg:flex-row-reverse lg:items-center gap-3 lg:gap-6 mb-5 md:mb-7">
        <div className="flex gap-2.5 lg:w-[400px] shrink-0">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="menu-search" className="sr-only">Search food or drinks</label>
            <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 pointer-events-none" aria-hidden="true" />
            <input ref={field} id="menu-search" type="search" enterKeyHint="search" placeholder="Search food or drinks" value={text} onChange={(e) => setText(e.target.value)} className="dx-input pl-13 pr-12 [&::-webkit-search-cancel-button]:hidden" />
            {text && <button type="button" onClick={() => { setText(''); field.current?.focus(); }} aria-label="Clear the search" className="dx-touch absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-full"><X className="w-5 h-5" aria-hidden="true" /></button>}
          </div>
          <button type="button" aria-expanded={filtering} aria-controls="menu-filter" aria-label="Filter and sort" onClick={() => setFiltering(!filtering)} className="dx-round w-[52px] h-[52px]"><SlidersHorizontal className="w-5 h-5" aria-hidden="true" />{(vegetarian || quick || sort !== 'Popular') && <span aria-hidden="true" className="dx-dot" />}</button>
        </div>
        <div role="group" aria-label="Categories" className="flex-1 min-w-0 flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 md:-mx-1 md:px-1 py-1">
          {chips.map((name) => <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)} className="dx-chip shrink-0">{name}</button>)}
        </div>
      </div>
      {filtering && (
        <section id="menu-filter" aria-labelledby="filter-title" className="dx-rise bg-card rounded-[28px] shadow-float px-5 py-5 mb-6 md:max-w-[440px] lg:ml-auto">
          <h2 id="filter-title" className="dx-h3 mb-1">Filter</h2>
          <Toggle label="Vegetarian only" checked={vegetarian} onChange={setVegetarian} />
          <Toggle label="Ready in 15 minutes" checked={quick} onChange={setQuick} />
          <p id="sort-title" className="mt-2 mb-2">Sort by</p>
          <div role="group" aria-labelledby="sort-title" className="flex flex-wrap gap-2 mb-4">{Object.keys(SORTS).map((name) => <button key={name} type="button" aria-pressed={sort === name} onClick={() => setSort(name)} className="dx-chip">{name}</button>)}</div>
          <button type="button" onClick={() => setFiltering(false)} className="dx-btn-primary w-full">Show {plural(found.length)}</button>
        </section>
      )}
      <p role="status" className={narrowed && !loading ? 'font-semibold mb-4' : 'sr-only'}>{loading ? '' : plural(found.length)}</p>
      {loading ? <DishesLoading />
        : failed ? <Notice kind="error" title="The menu could not be loaded" action={<button type="button" onClick={reload} className="dx-btn-ghost dx-small">Try again</button>}>Check your connection.</Notice>
          : found.length ? <Dishes products={found} deals={deals} />
            : <Empty icon={Search} title="No dishes found" action={<button type="button" onClick={clear} className="dx-btn-ghost">Clear search and filters</button>}>Try another word or category.</Empty>}
    </div>
  );
};

export default Menu;
