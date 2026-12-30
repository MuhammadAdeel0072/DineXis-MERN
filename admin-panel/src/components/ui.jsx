// The building blocks of the office screens.
import { useId, useState } from 'react';
import { AlertTriangle, Check, CircleCheck, Eye, EyeOff, Info } from 'lucide-react';

export const Card = ({ title, action, children, className = '' }) => (
  <section aria-label={title} className={`dx-card p-5 md:p-[22px] ${className}`}>
    {title && <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><h2 className="dx-h3">{title}</h2>{action}</div>}
    {children}
  </section>
);

const NOTICE = {
  error: ['bg-danger-bg', 'text-danger', AlertTriangle], warning: ['bg-warn-bg', 'text-warn', AlertTriangle],
  info: ['bg-info-bg', 'text-info', Info], success: ['bg-ok-bg', 'text-ok', CircleCheck],
};
/** A coloured message with an icon, and perhaps something to press. */
export const Notice = ({ kind = 'info', title, children, action, className = '' }) => {
  const [background, colour, Icon] = NOTICE[kind];
  return (
    <div data-kind={kind} role={kind === 'error' ? 'alert' : 'status'} className={`flex flex-wrap items-center gap-3 px-4 py-3.5 rounded-2xl ${background} ${className}`}>
      <Icon className={`w-5 h-5 shrink-0 ${colour}`} aria-hidden="true" />
      <div className="flex-1 min-w-[9rem]">{title && <p className="font-semibold text-[15px] dx-break">{title}</p>}{children && <div className="text-sm dx-break">{children}</div>}</div>
      {action}
    </div>
  );
};
export const LoadError = ({ message, onRetry }) => <Notice kind="error" action={<button type="button" onClick={onRetry} className="dx-btn-ghost dx-small">Try again</button>}>{message}</Notice>;

/** A figure with its name and a line about it. */
export const Kpi = ({ label, value, note, tone = '' }) => (
  <div className="dx-card p-4 sm:p-5"><p className="text-sm font-medium text-soft">{label}</p><p className={`dx-num mt-1.5 dx-break ${tone}`}>{value}</p>{note && <p className="text-[13px] text-soft mt-1.5">{note}</p>}</div>
);

export const Chips = ({ label, options, value, onChange, className = '' }) => (
  <div role="group" aria-label={label} className={`flex gap-2 max-md:-mx-5 max-md:px-5 max-md:py-1 max-md:overflow-x-auto no-scrollbar md:flex-wrap ${className}`}>
    {options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className="dx-chip shrink-0">{text}</button>)}
  </div>
);

const TILE = { brand: 'bg-peach text-rust', error: 'bg-danger-bg text-danger', warning: 'bg-warn-bg text-warn', info: 'bg-info-bg text-info', success: 'bg-ok-bg text-ok' };
/** An icon, two lines, and something at the end. */
export const Item = ({ icon: Icon, tone = 'brand', title, children, end, className = '' }) => (
  <div className={`flex flex-wrap sm:flex-nowrap items-center gap-3.5 py-3 ${className}`}>
    {Icon && <span className={`dx-tile ${TILE[tone]}`}><Icon className="w-5 h-5" aria-hidden="true" /></span>}
    <div className="flex-1 min-w-[9rem]"><p className="font-semibold text-[15px] dx-break">{title}</p>{children && <div className="text-sm text-soft dx-break">{children}</div>}</div>
    {end}
  </div>
);

/** Names and values; the last one may be the total. */
export const Pairs = ({ rows, className = '' }) => (
  <dl className={`space-y-2.5 ${className}`}>{rows.filter(Boolean).map(([label, value, strong]) => <div key={label} className="flex items-baseline justify-between gap-4 text-[15px]"><dt className={strong ? 'font-bold' : 'text-soft'}>{label}</dt><dd className={`text-right ${typeof value === 'string' && value.length < 24 ? 'whitespace-nowrap' : 'dx-break'} ${strong ? 'dx-h2' : 'font-semibold'}`}>{value}</dd></div>)}</dl>
);

export const Progress = ({ share, tone = 'bg-brand', className = '' }) => <span aria-hidden="true" className={`block h-2 rounded-full bg-sand overflow-hidden ${className}`}><span className={`block h-full rounded-full ${tone}`} style={{ width: share > 0 ? `${Math.max(1, Math.min(100, share * 100))}%` : 0 }} /></span>;

/** A ring of parts: [[name, value, colour]]. The list beside it says the same in words. */
export const Donut = ({ parts, size = 124 }) => {
  const total = parts.reduce((sum, [, value]) => sum + value, 0);
  const round = 2 * Math.PI * 42;
  const arcs = parts.filter(([, value]) => value > 0).map(([name, value, colour], i, all) => ({ name, colour, size: value / total, from: all.slice(0, i).reduce((sum, [, v]) => sum + v, 0) / total }));
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" className="shrink-0 -rotate-90">
      <circle cx="50" cy="50" r="42" fill="none" strokeWidth="16" stroke="var(--color-sand)" />
      {arcs.map((a) => <circle key={a.name} cx="50" cy="50" r="42" fill="none" strokeWidth="16" stroke={a.colour} strokeDasharray={`${Math.max(0.5, a.size * round - (arcs.length > 1 ? 1.5 : 0))} ${round}`} strokeDashoffset={-a.from * round} />)}
    </svg>
  );
};

export const Toggle = ({ label, hint, checked, onChange, disabled }) => (
  <label className="flex items-center justify-between gap-4 min-h-11 cursor-pointer text-[15px]">
    <span className="min-w-0">{label}{hint && <span className="block text-[13px] text-soft">{hint}</span>}</span>
    <span className="relative inline-flex shrink-0">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer absolute inset-0 z-10 w-full h-full m-0 opacity-0 cursor-pointer disabled:cursor-default" />
      <span aria-hidden="true" className={`relative w-[52px] h-[30px] shrink-0 rounded-full transition duration-200 peer-focus-visible:outline-3 peer-focus-visible:outline-info peer-focus-visible:outline-offset-2 ${checked ? 'bg-[#1f7a4d]' : 'bg-edge'} ${disabled ? 'opacity-50' : ''}`}>
        <span className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full bg-white inline-flex items-center justify-center transition-transform duration-200 ${checked ? 'translate-x-[22px]' : ''}`}>{checked && <Check className="w-3.5 h-3.5 text-[#1f7a4d]" strokeWidth={3} />}</span>
      </span>
    </span>
  </label>
);

/** A text field with its label, hint and mistake. Passwords can be shown. */
export const Field = ({ label, hint, error, type = 'text', className = '', ...input }) => {
  const id = useId();
  const [shown, setShown] = useState(false);
  const secret = type === 'password';
  return (
    <div className={className}>
      <label htmlFor={id} className="dx-label">{label}</label>
      <div className="relative">
        <input id={id} type={secret && shown ? 'text' : type} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-text` : undefined} className={`dx-input ${secret ? '!pr-14' : ''}`} {...input} />
        {secret && <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide what you typed' : 'Show what you typed'} className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center rounded-full text-soft hover:bg-tint">{shown ? <EyeOff className="w-5 h-5" aria-hidden="true" /> : <Eye className="w-5 h-5" aria-hidden="true" />}</button>}
      </div>
      {(error || hint) && <p id={`${id}-text`} className={error ? 'text-sm text-danger mt-2' : 'dx-hint'}>{error || hint}</p>}
    </div>
  );
};

/**
 * A list that reads as a table on wide screens and as cards on small ones.
 * `head` names the columns; '>' at the end puts a column to the right.
 * `fit`: how much space the table needs, s, m or l.
 * items: [{ key, label, cells, foot, faded }]; an empty cell is left out on phones.
 */
export const Rows = ({ label, cols, head, items, empty = 'Nothing here.', fit = 'm', title, children }) => (
  <section aria-label={label} data-fit={fit} className="@container dx-card overflow-hidden" style={{ '--cols': cols }}>
    {title}
    {items.length > 0 && <div aria-hidden="true" className="hidden tabled:grid gap-x-4 items-center px-5 py-3 bg-tint text-[13px] font-medium text-soft [grid-template-columns:var(--cols)]">{head.map((name, i) => <span key={i} className={name.endsWith('>') ? 'text-right' : ''}>{name.replace('>', '')}</span>)}</div>}
    {items.length === 0 ? <p className="dx-empty">{empty}</p> : (
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.key} aria-label={item.label} className={`px-4 sm:px-5 py-3.5 text-[15px] ${item.faded ? 'text-soft' : ''}`}>
            <div className="flex flex-col gap-1.5 tabled:grid tabled:gap-x-4 tabled:items-center tabled:min-h-11 tabled:[grid-template-columns:var(--cols)]">
              {item.cells.map((cell, i) => {
                const right = head[i]?.endsWith('>');
                const none = cell === null || cell === undefined || cell === false || cell === '';
                const name = head[i]?.replace('>', '');
                return (
                  <div key={i} className={`min-w-0 dx-break ${none ? 'hidden tabled:block' : ''} ${right ? 'tabled:text-right' : ''} ${i && name && !none ? 'flex justify-between items-baseline gap-4 tabled:block' : ''} ${name || none ? '' : 'flex flex-wrap gap-2 pt-1.5 tabled:pt-0 tabled:justify-end'}`}>
                    {i > 0 && name && !none && <span aria-hidden="true" className="tabled:hidden shrink-0 text-soft">{name}</span>}
                    {i > 0 && name ? <div className={`min-w-0 text-right ${right ? '' : 'tabled:text-left'}`}>{cell}</div> : cell}
                  </div>
                );
              })}
            </div>
            {item.foot && <div className="mt-1.5 text-sm text-soft dx-break space-y-0.5">{item.foot}</div>}
          </li>
        ))}
      </ul>
    )}
    {children}
  </section>
);

const Press = ({ onClick, label, current, children }) => {
  const style = 'w-full flex flex-col items-center justify-end gap-1.5 rounded-xl p-1';
  return onClick ? <button type="button" onClick={onClick} aria-label={label} aria-current={current || undefined} className={`${style} hover:bg-tint`}>{children}</button> : <div className={style}>{children}</div>;
};
/** Standing bars with their amounts. With `onClick` a bar can be pressed. */
export const Bars = ({ bars, height = 170 }) => {
  const most = Math.max(...bars.map((b) => b.value), 0);
  return (
    <ul className="flex items-end gap-1.5 sm:gap-4">
      {bars.map((b) => (
        <li key={b.key} className="flex-1 min-w-0">
          <Press onClick={b.onClick} label={b.title} current={b.current}>
            <span className="text-[11px] sm:text-[13px] font-semibold whitespace-nowrap">{b.text}</span>
            <span aria-hidden="true" className={`block w-full max-w-14 rounded-lg ${b.current ? 'bg-brand' : 'bg-gold/60'}`} style={{ height: most > 0 && b.value > 0 ? Math.max(4, (b.value / most) * height) : 2 }} />
            <span className="text-[13px] text-soft">{b.name}</span>
          </Press>
        </li>
      ))}
    </ul>
  );
};
