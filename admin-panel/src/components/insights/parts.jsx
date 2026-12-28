import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, CircleHelp, Minus, Table2, ChartSpline } from 'lucide-react';
import { pct, span } from '../../utils/insightText';

/** What a figure means, in plain words. Opens on hover, focus or tap. */
export const Explain = ({ about, children }) => {
  const [place, setPlace] = useState(null);
  const button = useRef(null);
  const id = useId();
  const open = () => {
    const box = button.current.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 32);
    const left = Math.max(16, Math.min(box.left + box.width / 2 - width / 2, window.innerWidth - width - 16));
    setPlace(box.bottom > window.innerHeight - 180 ? { left, width, bottom: window.innerHeight - box.top + 4 } : { left, width, top: box.bottom + 4 });
  };
  const close = () => setPlace(null);
  useEffect(() => {
    if (!place) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    return () => { document.removeEventListener('keydown', onKey); window.removeEventListener('scroll', close, true); };
  }, [place]);
  return (
    <>
      <button ref={button} type="button" aria-label={`What is ${about}?`} aria-describedby={place ? id : undefined} onClick={open} onFocus={open} onBlur={close} onMouseEnter={open} onMouseLeave={close} className="inline-flex items-center justify-center w-6 !min-h-6 rounded-full text-muted hover:text-soft-white align-middle shrink-0">
        <CircleHelp className="w-4 h-4" aria-hidden="true" />
      </button>
      {place && createPortal(<div id={id} role="tooltip" style={place} className="fixed z-[120] rounded-lg bg-surface-2 border border-white/15 shadow-xl px-4 py-3 text-sm leading-relaxed text-soft-white">{children}</div>, document.body)}
    </>
  );
};

/**
 * How a figure moved. `good` says which way is good; without it the change is
 * neither. `points` compares shares, in percentage points.
 */
export const Delta = ({ now, before, good = 'up', points = false, vs = false, format }) => {
  if (now === null || now === undefined || before === null || before === undefined || (!points && before <= 0)) return <span className="text-sm text-muted">Nothing to compare with</span>;
  const moved = points ? (now - before) * 100 : ((now - before) / before) * 100;
  const text = format ? format(Math.abs(now - before)) : points ? `${Math.abs(moved).toFixed(1)} points` : `${Math.abs(moved) >= 1000 ? 'over 1,000' : Math.abs(moved).toFixed(Math.abs(moved) < 10 ? 1 : 0)}%`;
  const flat = Math.abs(moved) < 0.05 || (format && text === format(0));
  const Icon = flat ? Minus : moved > 0 ? ArrowUp : ArrowDown;
  const tone = flat || !good ? 'text-muted' : (moved > 0) === (good === 'up') ? 'text-success' : 'text-error';
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-semibold whitespace-nowrap ${tone}`}>
      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="sr-only">{flat ? 'No change' : moved > 0 ? 'Up' : 'Down'} </span>{flat ? 'Same' : text}{vs && <span className="font-normal text-muted">{flat ? 'as' : moved > 0 ? 'higher than' : 'lower than'} before</span>}
    </span>
  );
};

export const Panel = ({ title, about, note, actions, children, className = '', id }) => (
  <section id={id} aria-label={title} className={`ins-panel p-4 sm:p-6 scroll-mt-4 ${className}`}>
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 mb-4">
      <div className="min-w-0">
        <h2 className="ins-h2 flex items-center gap-1">{title}{about && <Explain about={title.toLowerCase()}>{about}</Explain>}</h2>
        {note && <p className="text-sm text-muted mt-0.5 max-w-prose">{note}</p>}
      </div>
      {actions}
    </header>
    {children}
  </section>
);

/** A chart, and the same figures as a table for those who prefer to read. */
export const ChartPanel = ({ table, children, ...panel }) => {
  const [asTable, setAsTable] = useState(false);
  return (
    <Panel {...panel} actions={(
      <div className="flex flex-wrap items-center gap-2">{panel.actions}
        <button type="button" aria-pressed={asTable} onClick={() => setAsTable(!asTable)} className="inline-flex items-center gap-2 min-h-[44px] px-3 -my-2 rounded-lg text-sm text-muted hover:text-soft-white">
          {asTable ? <ChartSpline className="w-4 h-4" aria-hidden="true" /> : <Table2 className="w-4 h-4" aria-hidden="true" />}{asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>
    )}>
      {asTable ? <div className="relative max-h-[26rem] overflow-auto">{table}</div> : children}
    </Panel>
  );
};

export const Table = ({ label, heads, rows, wide = false }) => (
  <div className="relative w-full overflow-x-auto"><table className="ins-table" style={wide ? { minWidth: '36rem' } : undefined}>
    <caption className="sr-only">{label}</caption>
    <thead><tr>{heads.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map(({ key, cells: [first, ...rest] }) => <tr key={key}><th scope="row" className="font-semibold">{first}</th>{rest.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
  </table></div>
);

/** One figure among others. The whole of it opens the page behind it. */
export const Figure = ({ label, about, value, hint, to, children }) => (
  <div className="relative min-w-0 p-4 sm:p-5 hover:bg-white/[0.03] transition-colors">
    <div className="flex items-start justify-between gap-1 min-h-6 leading-6 text-sm text-muted">
      {to ? <Link to={to} className="after:absolute after:inset-0 hover:text-soft-white">{label}</Link> : <span>{label}</span>}
      {about && <span className="relative z-10 inline-flex"><Explain about={label.toLowerCase()}>{about}</Explain></span>}
    </div>
    <p className="mt-1 text-xl sm:text-2xl font-semibold text-soft-white break-words">{value}</p>
    <div className="mt-1 min-h-[1.25rem]">{children}</div>
    {hint && <p className="text-sm text-muted mt-1">{hint}</p>}
  </div>
);
/** Figures that belong together, parted by lines, not boxes. */
export const Figures = ({ children, className = '' }) => (
  <div className={`grid grid-cols-2 xl:grid-cols-4 gap-px bg-white/10 overflow-hidden [&>*]:bg-surface ${className}`}>{children}</div>
);

/** Ranked amounts. Length shows the size; the words carry the figures. */
export const Bars = ({ rows, color = 'var(--viz-now)', empty = 'Nothing in this period.' }) => {
  const most = Math.max(...rows.map((r) => r.value), 0);
  if (!rows.length) return <p className="text-sm text-muted py-6">{empty}</p>;
  return (
    <ul className="space-y-1">
      {rows.map((r) => {
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-4 text-sm"><span className="text-soft-white font-medium min-w-0 break-words text-left">{r.label}</span><span className="text-soft-white font-semibold tabular-nums whitespace-nowrap">{r.text}</span></span>
            <span aria-hidden="true" className="block mt-1.5 h-2 rounded-r bg-white/5">{r.value > 0 && <span className="ins-grow block h-2 rounded-r" style={{ width: `max(3px, ${(r.value / most) * 100}%)`, background: r.color || color }} />}</span>
            {r.note && <span className="flex flex-wrap items-center justify-between gap-x-4 mt-1 text-sm text-muted">{r.note}</span>}
          </>
        );
        return (
          <li key={r.key}>{r.to ? <Link to={r.to} className="block rounded-lg -mx-2 px-2 py-2 hover:bg-white/5">{body}</Link>
            : r.onClick ? <button type="button" onClick={r.onClick} className="block w-[calc(100%+1rem)] rounded-lg -mx-2 px-2 py-2 hover:bg-white/5">{body}</button> : <div className="py-2">{body}</div>}</li>
        );
      })}
    </ul>
  );
};

/** One whole and its parts. The list below names every part and its share. */
export const Whole = ({ parts, label }) => {
  const total = parts.reduce((sum, p) => sum + Math.max(p.value, 0), 0);
  if (!total) return null;
  return (
    <div role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${pct(p.value / total)}`).join(', ')}`} className="flex gap-0.5 h-3 mb-4">
      {parts.filter((p) => p.value > 0).map((p) => <span key={p.name} title={`${p.name}: ${pct(p.value / total)}`} className="block h-3 first:rounded-l-full last:rounded-r-full" style={{ flex: `${p.value} 1 0`, minWidth: 3, background: p.color }} />)}
    </div>
  );
};

export const Dot = ({ color }) => <span aria-hidden="true" className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: color }} />;

export const Empty = ({ title, children, action }) => (
  <div className="ins-panel px-6 py-14 text-center">
    <p className="text-lg font-semibold text-soft-white">{title}</p>
    <p className="mt-2 text-muted max-w-md mx-auto">{children}</p>
    {action && <div className="mt-6">{action}</div>}
  </div>
);

const Waiting = () => (
  <div role="status" className="space-y-6">
    <span className="sr-only">Loading the figures…</span>
    <div className="dx-skeleton h-5 w-72 max-w-full" />
    <div className="dx-skeleton h-[26rem] !rounded-2xl" />
    <div className="grid lg:grid-cols-2 gap-6"><div className="dx-skeleton h-64 !rounded-2xl" /><div className="dx-skeleton h-64 !rounded-2xl" /></div>
  </div>
);

/** Loading, errors and the dates, the same on every page. */
export const Frame = ({ state: { data, error, busy, load }, children }) => (
  <div className="space-y-6">
    {error && <div className="dx-alert-error" role="alert"><p className="flex-1 min-w-0">{error}{data ? ' These are the last figures we loaded.' : ''}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Try again</button></div>}
    {!data ? !error && <Waiting /> : (
      <div aria-busy={busy} className={`space-y-6 transition-opacity ${busy ? 'opacity-50' : ''}`}>
        <p className="text-sm text-muted" aria-live="polite">
          <span className="text-soft-white font-medium">{span(data.period)}</span>{data.period.isLive ? ', up to now' : ''}. {data.period.previous ? `Compared with ${span(data.period.previous)}, the same ${data.period.length === 1 ? 'weekday' : 'weekdays'}.` : 'Your sales records do not go back far enough to compare this with an earlier period.'}
        </p>
        {children(data)}
      </div>
    )}
  </div>
);
