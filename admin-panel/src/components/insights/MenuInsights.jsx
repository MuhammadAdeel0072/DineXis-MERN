import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useInsight } from '../../hooks/useInsight';
import { mayOpen } from '../../utils/pageAccess';
import Dialog from '../Dialog';
import { dishName, GROUPS, num, pct, plural, pointName, rs, axisLabel } from '../../utils/insightText';
import { Bars, Delta, Empty, Frame, Panel } from './parts';
import { Columns, DishMap } from './charts';

const DishDialog = ({ dish, id, size, query, onClose }) => {
  const { can } = useAuth();
  const { data, error, load } = useInsight(`dishes/${id}?${query}&size=${encodeURIComponent(size)}`);
  const left = data && data.cost !== null && data.cost !== undefined ? data.price - data.cost : null;
  const unit = data?.chart.unit;
  return (
    <Dialog wide title={dish ? dishName(dish) : data ? dishName(data) : 'Dish'} onClose={onClose}>
      {error ? <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost">Try again</button></div>
        : !data ? <div role="status" className="dx-skeleton h-80"><span className="sr-only">Loading…</span></div> : (
          <div className="space-y-6">
            {dish?.margin < 0 ? <p className="text-soft-white"><strong className="text-error">Sells below its cost.</strong> Raise the price, make the portion smaller, or find a cheaper supplier.</p>
              : dish?.group && <p className="text-soft-white"><strong>{GROUPS[dish.group].name}.</strong> {GROUPS[dish.group].tip}</p>}
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[['Sold', num(dish?.qty ?? 0)], ['Sales', rs(dish?.sales ?? 0)], ['Menu price', rs(data.price)], ...('cost' in data ? [['Left a portion', left === null ? 'Not known' : rs(left)]] : [])].map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="text-xl font-semibold text-soft-white">{v}</dd></div>)}
            </dl>
            <div><h3 className="ins-h2 mb-2">Portions sold</h3>
              <Columns title="Portions sold over time" points={data.chart.points.filter((p) => p.qty !== null).map((p) => ({ ...p, x: axisLabel(unit, p) }))} x="x" y="qty" name="sold" tip={{ title: (p) => pointName(unit, p) }} height={170} /></div>
            {'ingredients' in data && (
              <div><h3 className="ins-h2">What a portion costs{data.cost !== null && `: ${rs(data.cost)}`}</h3>
                {data.cost === null && <p className="text-sm text-muted mt-1">Not known yet. Add a recipe, or type in your own figure.</p>}
                {data.cost !== null && data.costFrom === 'owner' && <p className="text-sm text-muted mt-1">Your own figure{data.ingredients.length ? '. The recipe below may add up to something else.' : '.'}</p>}
                {data.ingredients.length > 0 && <div className="mt-2"><Bars rows={data.ingredients.map((i) => ({ key: i.name, label: i.name, value: i.cost || 0, text: i.cost === null ? 'No price yet' : `Rs. ${i.cost.toLocaleString('en-US')}` }))} /></div>}
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              {mayOpen(can, '/menu') && <Link to="/menu" className="dx-btn-ghost">Change the price</Link>}
              {can('owner') && <Link to="/profit" className="dx-btn-ghost">Set the cost</Link>}
              {mayOpen(can, '/stock') && <Link to="/stock?tab=recipes" className="dx-btn-ghost">Open recipes</Link>}
            </div>
          </div>
        )}
    </Dialog>
  );
};

const PLAIN = [['name', 'Dish'], ['qty', 'Sold'], ['sales', 'Sales'], ['change', 'Against before']];
const COSTED = [...PLAIN, ['portionMargin', 'Left a portion'], ['margin', 'Left in all']];
const valueOf = (d, key) => (key === 'name' ? dishName(d).toLowerCase() : key === 'change' ? d.sales - d.salesBefore : d[key]);

const DishTable = ({ dishes, seesCosts, compared, onPick }) => {
  const [sort, setSort] = useState({ key: 'sales', up: false });
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const heads = seesCosts ? COSTED : PLAIN;
  const rows = useMemo(() => dishes.filter((d) => dishName(d).toLowerCase().includes(text.trim().toLowerCase())).sort((a, b) => {
    const [x, y] = [valueOf(a, sort.key), valueOf(b, sort.key)];
    if (x === null || y === null) return (x === null) - (y === null); // not known comes last
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.up ? 1 : -1);
  }), [dishes, text, sort]);
  const shown = all || text ? rows : rows.slice(0, 12);
  return (
    <>
      <label className="relative block max-w-xs mb-3"><span className="sr-only">Find a dish</span><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" /><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Find a dish" className="dx-input !pl-10" /></label>
      <div className="relative overflow-x-auto"><table className="ins-table" style={{ minWidth: seesCosts ? '44rem' : '28rem' }}>
        <thead><tr>{heads.map(([key, name]) => (
          <th key={key} scope="col" aria-sort={sort.key === key ? (sort.up ? 'ascending' : 'descending') : 'none'}>
            <button type="button" onClick={() => setSort({ key, up: sort.key === key ? !sort.up : key === 'name' })} className={`inline-flex items-center gap-1 !min-h-[32px] hover:text-soft-white ${sort.key === key ? 'text-soft-white' : ''}`}>{name}{sort.key === key && (sort.up ? <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />)}</button>
          </th>
        ))}</tr></thead>
        <tbody>{shown.map((d) => (
          <tr key={`${d.product}${d.variantName || ''}`} className="hover:bg-white/[0.03]">
            <th scope="row"><button type="button" onClick={() => onPick(d)} className="text-left font-semibold text-soft-white hover:text-gold hover:underline underline-offset-4 !min-h-[24px]">{dishName(d)}</button><span className="block font-normal text-muted">{d.category}</span></th>
            <td>{num(d.qty)}</td><td className="font-semibold">{rs(d.sales)}</td>
            <td>{d.qty === 0 ? <span className="text-warning">Not sold, was {num(d.qtyBefore)}</span> : d.salesBefore > 0 ? <Delta now={d.sales} before={d.salesBefore} /> : <span className="text-muted">{compared ? 'New' : '–'}</span>}</td>
            {seesCosts && <><td className={d.portionMargin < 0 ? 'text-error' : ''}>{d.portionMargin === null ? <span className="text-muted">Not known</span> : rs(d.portionMargin)}</td><td>{d.margin === null ? <span className="text-muted">Not known</span> : rs(d.margin)}</td></>}
          </tr>
        ))}</tbody>
      </table></div>
      {!rows.length && <p className="text-sm text-muted py-8 text-center">No dish has this name.</p>}
      {!text && rows.length > 12 && <button type="button" onClick={() => setAll(!all)} className="ins-link mt-2">{all ? 'Show fewer' : `Show all ${plural(rows.length, 'dish', 'dishes')}`}</button>}
    </>
  );
};

const MenuInsights = ({ query, params, setParams }) => {
  const state = useInsight(`menu?${query}`);
  const show = params.get('show') || '';
  const set = (changes) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const pick = (d) => set({ dish: d.product, size: d.variantName });
  const [id, size] = [params.get('dish'), params.get('size') || ''];
  return (
    <Frame state={state}>{(d) => {
      if (!d.dishes.length) return <Empty title="No dishes were sold in this period">Choose a longer period to compare your dishes.</Empty>;
      const { dishes, limits, seesCosts } = d;
      const losing = dishes.filter((x) => x.margin < 0);
      const chosen = show === 'losing' ? losing : show && GROUPS[show] ? dishes.filter((x) => x.group === show) : dishes;
      const chips = [['', 'All', dishes.length], ...(losing.length ? [['losing', 'Below cost', losing.length]] : []), ...(limits ? Object.entries(GROUPS).map(([key, g]) => [key, g.name, dishes.filter((x) => x.group === key).length]) : [])];
      return (
        <>
          {seesCosts && chips.length > 1 && <div role="group" aria-label="Kind of dish" className="flex flex-wrap gap-2">{chips.map(([key, name, n]) => <button key={key} type="button" aria-pressed={key === show} onClick={() => set({ show: key })} className="ins-chip">{name}<span className="tabular-nums opacity-80">{n}</span></button>)}</div>}
          <div className={seesCosts ? 'grid xl:grid-cols-[2fr_1fr] gap-6' : ''}>
            {seesCosts && (
              <Panel title="Which dishes earn their place" about="Each dot is a dish. Further right sells more, higher up leaves more money after its ingredients. Dishes without a known cost are not shown." note={show && GROUPS[show] ? GROUPS[show].tip : undefined}>
                {limits ? <DishMap dishes={dishes} limits={limits} group={GROUPS[show] || show === 'losing' ? show : ''} onPick={pick} />
                  : <div className="py-10 text-center"><p className="text-soft-white font-semibold">Not enough to compare yet</p><p className="mt-1 text-sm text-muted max-w-sm mx-auto">This needs at least 4 dishes with a known cost and 30 portions sold.</p><Link to="/stock?tab=recipes" className="dx-btn-ghost mt-4">Add recipes</Link></div>}
              </Panel>
            )}
            <div className="space-y-6 min-w-0">
              {seesCosts && (
                <Panel title="Food cost" about="Of every Rs. 100 in dish sales, how much the ingredients cost.">
                  <p className="text-3xl font-semibold text-soft-white">{d.foodShare.now === null ? 'Not known' : pct(d.foodShare.now, 1)}</p>
                  {d.foodShare.now !== null && <div className="mt-1"><Delta {...d.foodShare} good="down" points vs /></div>}
                  {d.uncostedShare > 0 && <p className="mt-3 text-sm text-muted">{pct(d.uncostedShare)} of dish sales have no known cost and are left out. <Link to="/stock?tab=recipes" className="text-gold underline underline-offset-4">Add recipes</Link></p>}
                </Panel>
              )}
              <Panel title={seesCosts && d.categories.length > 5 ? 'Top categories' : 'By category'}><Bars rows={d.categories.filter((c) => c.sales > 0).slice(0, seesCosts ? 5 : 8).map((c) => ({ key: c.category, label: c.category, value: c.sales, text: rs(c.sales), note: <><span>{num(c.qty)} sold</span><Delta now={c.sales} before={c.before} /></> }))} /></Panel>
            </div>
          </div>
          <Panel title={show === 'losing' ? 'Dishes below cost' : GROUPS[show]?.name || 'All dishes'}><DishTable key={show} dishes={chosen} seesCosts={seesCosts} compared={Boolean(d.period.previous)} onPick={pick} /></Panel>
          {id && <DishDialog id={id} size={size} dish={dishes.find((x) => x.product === id && (x.variantName || '') === size)} query={query} onClose={() => set({ dish: '', size: '' })} />}
        </>
      );
    }}</Frame>
  );
};

export default MenuInsights;
