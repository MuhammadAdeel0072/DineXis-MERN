import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, Image as ImageIcon, Plus } from 'lucide-react';
import api, { socket } from '../services/api';
import PageTitle from '../components/PageTitle';
import MenusDialog from '../components/MenusDialog';
import CategoriesDialog from '../components/menu/CategoriesDialog';
import DishEditor from '../components/menu/DishEditor';
import { Chips, LoadError, Rows } from '../components/ui';
import { Loading, SearchBox } from '../components/stock/parts';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { money } from '../utils/moneyText';

const priceText = (dish) => {
  const prices = (dish.variants || []).map((v) => Number(v.price)).filter(Number.isFinite);
  if (!prices.length) return money(dish.price);
  const [least, most] = [Math.min(...prices), Math.max(...prices)];
  return least === most ? money(least) : `${money(least)} to ${most.toLocaleString()}`;
};

const Traits = ({ dish }) => {
  const list = [dish.spicyLevel > 0 && ['warning', `Spicy ${dish.spicyLevel} of 3`], dish.isSpecial && ['gold', 'Special'], dish.isVegetarian && ['success', 'Vegetarian']].filter(Boolean);
  return list.length ? <span className="inline-flex flex-wrap gap-1.5">{list.map(([tone, text]) => <span key={text} className={`dx-badge dx-badge-${tone}`}>{text}</span>)}</span> : <span className="text-soft">None</span>;
};
const saleOf = (dish) => (dish.isAvailable === false ? ['error', 'Sold out'] : dish.isServed === false ? ['info', 'Not served now'] : ['success', 'Yes']);

/** Every dish, what it costs, and whether guests can order it. */
const MenuManagement = () => {
  const [params, setParams] = useSearchParams();
  const products = useLoad('/products', 'The menu could not be loaded.');
  const groups = useLoad('/categories', 'Categories could not be loaded.');
  const { busy, save } = useSave();
  const [show, setShow] = useState('all');
  const [open, setOpen] = useState(null); // { kind, dish }
  const { load } = products;
  const loadGroups = groups.load;
  const search = params.get('search') || '';

  useEffect(() => {
    const onAction = (data) => { if (data?.type?.includes('category')) loadGroups(); if (data?.type === 'menuUpdate') load(); };
    socket.on('menuUpdated', load);
    socket.on('adminAction', onAction);
    return () => { socket.off('menuUpdated', load); socket.off('adminAction', onAction); };
  }, [load, loadGroups]);

  const dishes = Array.isArray(products.data) ? products.data : [];
  const categories = (Array.isArray(groups.data) ? groups.data : []).map((c) => (typeof c === 'string' ? c : c.name)).filter(Boolean);
  const soldOut = dishes.filter((d) => d.isAvailable === false);
  const words = search.trim().toLowerCase();
  const shown = dishes.filter((d) => (show === 'all' || (show === 'soldOut' ? d.isAvailable === false : `c:${d.category}` === show)) && `${d.name} ${d.category} ${d.code || ''}`.toLowerCase().includes(words));
  const close = () => setOpen(null);
  const toggle = (dish) => {
    const isAvailable = dish.isAvailable === false;
    save(() => api.patch(`/products/${dish._id}/availability`, { isAvailable }), isAvailable ? `${dish.name} can be ordered again` : `${dish.name} is sold out`, load);
  };

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Menu" actions={(
        <>
          <button type="button" onClick={() => setOpen({ kind: 'menus' })} className="dx-btn-ghost"><Clock className="w-4 h-4" aria-hidden="true" />Menus with hours</button>
          <button type="button" onClick={() => setOpen({ kind: 'categories' })} className="dx-btn-ghost">Categories</button>
          <button type="button" onClick={() => setOpen({ kind: 'dish' })} className="dx-btn-primary"><Plus className="w-4 h-4" aria-hidden="true" />Add dish</button>
        </>
      )}>{products.data && `${dishes.length} ${dishes.length === 1 ? 'dish' : 'dishes'} · ${soldOut.length} sold out`}</PageTitle>
      {(products.error || groups.error) && <LoadError message={products.error || groups.error} onRetry={() => { load(); loadGroups(); }} />}
      {!products.data ? !products.error && <Loading /> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Chips label="Which dishes" value={show} onChange={setShow} className="min-w-0 max-md:w-[calc(100%+2.5rem)] md:flex-1" options={[['all', `All ${dishes.length}`], ...categories.map((c) => [`c:${c}`, `${c} ${dishes.filter((d) => d.category === c).length}`]), ['soldOut', `Sold out ${soldOut.length}`]]} />
            <SearchBox label="Search dishes" value={search} onChange={(value) => setParams(value ? { search: value } : {}, { replace: true })} />
          </div>
          <Rows fit="l" label="Dishes" cols="minmax(9.5rem,1fr) 5.5rem 3.5rem minmax(7.5rem,10rem) 10rem 11.5rem 4.5rem" head={['Dish', 'Category', 'Code', 'Traits', 'Price>', 'For sale', '']}
            empty={dishes.length ? 'No dishes match.' : 'No dishes yet. Add your first one.'}
            items={shown.map((dish) => {
              const [tone, text] = saleOf(dish);
              return {
                key: dish._id, label: dish.name,
                cells: [
                  <span key="n" className="flex items-center gap-3">{dish.image ? <img src={dish.image} alt="" width="44" height="44" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} className="w-11 h-11 rounded-full object-cover bg-sand shrink-0" /> : <span className="w-11 h-11 rounded-full bg-sand shrink-0 inline-flex items-center justify-center"><ImageIcon className="w-5 h-5 text-soft" aria-hidden="true" /></span>}<strong className="min-w-0 dx-break">{dish.name}</strong></span>,
                  <span key="c" className="text-soft">{dish.category}</span>, dish.code, <Traits key="t" dish={dish} />, <span key="p" className="whitespace-nowrap">{priceText(dish)}</span>,
                  <span key="s" className="inline-flex flex-wrap items-center justify-end tabled:justify-start gap-x-2.5"><span className={`dx-badge dx-badge-${tone}`}>{text}</span><button type="button" disabled={busy} onClick={() => toggle(dish)} aria-label={dish.isAvailable === false ? `Make ${dish.name} available again` : `Mark ${dish.name} sold out`} className="dx-link">{dish.isAvailable === false ? 'Sell again' : 'Mark sold out'}</button></span>,
                  <button key="b" type="button" onClick={() => setOpen({ kind: 'dish', dish })} aria-label={`Edit ${dish.name}`} className="dx-btn-ghost dx-small">Edit</button>,
                ],
              };
            })} />
        </>
      )}
      {open?.kind === 'dish' && <DishEditor dish={open.dish} categories={categories} onClose={close} onSaved={() => { close(); load(); }} />}
      {open?.kind === 'categories' && <CategoriesDialog categories={categories} dishes={dishes} onChange={() => { loadGroups(); load(); }} onClose={close} />}
      {open?.kind === 'menus' && <MenusDialog dishes={dishes} onClose={() => { close(); load(); }} />}
    </div>
  );
};

export default MenuManagement;
