import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import PageTitle from '../PageTitle';
import { bigUnit } from '../../utils/stockText';
import { LoadError as Failed } from '../ui';

const TABS = [['ingredients', 'Ingredients'], ['recipes', 'Recipes'], ['buying', 'Buying'], ['suppliers', 'Suppliers'], ['waste', 'Waste and gaps'], ['dishes', 'Dish counts']];

/** The title of a stock page, and the way to the others. */
export const StockHead = ({ tab, title, note, actions }) => (
  <>
    <PageTitle title={title} actions={actions}>{note}</PageTitle>
    <nav aria-label="Stock sections" className="flex gap-2 max-md:-mx-5 max-md:px-5 max-md:py-1 max-md:overflow-x-auto no-scrollbar md:flex-wrap">
      {TABS.map(([key, label]) => <Link key={key} to={`/stock?tab=${key}`} aria-current={key === tab ? 'page' : undefined} className="dx-chip shrink-0">{label}</Link>)}
    </nav>
  </>
);

export const SearchBox = ({ label, value, onChange, className = 'w-full sm:w-80' }) => (
  <div className={`relative ${className}`}><Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-soft" aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className="dx-input !pl-12" /></div>
);

export const Field = ({ id, label, hint, children }) => (
  <div>
    <label htmlFor={id} className="dx-label">{label}</label>{children}
    {hint && <p className="dx-hint">{hint}</p>}
  </div>
);

export const LoadError = ({ error, load }) => (error ? <Failed message={error} onRetry={load} /> : null);

export const Loading = () => <div role="status" className="dx-skeleton h-56"><span className="sr-only">Loading…</span></div>;

/** A number with its unit: grams or kilograms, millilitres or litres. */
export const AmountInput = ({ id, unit, value, onChange, label, zero = false, ...props }) => (
  <div className="flex gap-2 min-w-0">
    <input id={id} aria-label={id ? undefined : label} type="number" inputMode="decimal" min={zero ? 0 : 0.001} step="any" value={value.text} onChange={(e) => onChange({ ...value, text: e.target.value })} className="dx-input min-w-0" {...props} />
    {bigUnit(unit) ? (
      <select aria-label={`Unit${label ? ` of ${label}` : ''}`} value={value.big ? 'big' : 'small'} onChange={(e) => onChange({ ...value, big: e.target.value === 'big' })} className="dx-input !w-24 shrink-0">
        <option value="big">{bigUnit(unit)}</option><option value="small">{unit}</option>
      </select>
    ) : <span className="self-center text-sm text-soft shrink-0">pieces</span>}
  </div>
);

/** Choose an ingredient that is not on the list yet. */
export const AddIngredient = ({ ingredients, chosen, onAdd, label = 'Add an ingredient' }) => {
  const left = ingredients.filter((i) => i.inUse && !chosen.includes(i._id));
  return (
    <select aria-label={label} value="" onChange={(e) => onAdd(left.find((i) => i._id === e.target.value))} disabled={!left.length} className="dx-input">
      <option value="">{left.length ? label : 'Every ingredient is on the list'}</option>
      {left.map((i) => <option key={i._id} value={i._id}>{i.name}</option>)}
    </select>
  );
};
