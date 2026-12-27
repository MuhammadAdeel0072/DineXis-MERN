import { bigUnit } from '../../utils/stockText';

export const Field = ({ id, label, hint, children }) => (
  <div>
    <label htmlFor={id} className="dx-label">{label}</label>{children}
    {hint && <p className="text-xs text-muted mt-1">{hint}</p>}
  </div>
);

export const LoadError = ({ error, load }) => (error ? (
  <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>
) : null);

export const Loading = () => <div role="status" className="dx-skeleton h-56"><span className="sr-only">Loading…</span></div>;

/** A number with its unit: grams or kilograms, millilitres or litres. */
export const AmountInput = ({ id, unit, value, onChange, label, zero = false, ...props }) => (
  <div className="flex gap-2 min-w-0">
    <input id={id} aria-label={id ? undefined : label} type="number" inputMode="decimal" min={zero ? 0 : 0.001} step="any" value={value.text} onChange={(e) => onChange({ ...value, text: e.target.value })} className="dx-input min-w-0" {...props} />
    {bigUnit(unit) ? (
      <select aria-label={`Unit${label ? ` of ${label}` : ''}`} value={value.big ? 'big' : 'small'} onChange={(e) => onChange({ ...value, big: e.target.value === 'big' })} className="dx-input !w-24 shrink-0">
        <option value="big">{bigUnit(unit)}</option><option value="small">{unit}</option>
      </select>
    ) : <span className="self-center text-sm text-muted shrink-0">pieces</span>}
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
