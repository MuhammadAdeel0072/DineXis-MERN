import { useMemo, useState } from 'react';
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { axisLabel, dishName, num, plural, pointName, rs, short } from '../../utils/insightText';

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const TICK = { fill: 'var(--viz-axis)', fontSize: 12 };
const GRID = <CartesianGrid vertical={false} stroke="var(--viz-grid)" />;
const RULE = { stroke: 'var(--viz-axis)', strokeWidth: 1 };

export const Tip = ({ title, rows, note }) => (
  <div role="status" className="rounded-lg bg-surface-2 border border-white/15 shadow-xl px-3.5 py-2.5 text-sm max-w-[16rem]">
    <p className="text-muted mb-1">{title}</p>
    {rows.map((r) => (
      <p key={r.name} className="flex items-center gap-2 text-soft-white"><span aria-hidden="true" className="w-3 h-0.5 rounded shrink-0" style={{ background: r.color || 'transparent' }} /><strong className="font-semibold tabular-nums">{r.value}</strong><span className="text-muted">{r.name}</span></p>
    ))}
    {note && <p className="text-muted mt-1">{note}</p>}
  </div>
);

const Key = ({ color, children }) => <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-4 h-0.5 rounded" style={{ background: color }} />{children}</span>;

/** Sales of this period on top of the same weekdays before. */
export const Trend = ({ chart, onPick, height = 260 }) => {
  const { unit, points } = chart;
  if (!points.length) return <p className="text-sm text-muted py-16 text-center">Nothing was sold in either period.</p>;
  const pick = onPick && unit === 'day' ? (state) => { const point = points[state?.activeTooltipIndex ?? state?.activeIndex]; if (point?.sales !== null && point) onPick(point.key); } : undefined;
  return (
    <figure>
      <div style={{ height }} className={pick ? 'cursor-pointer' : ''}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
          <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} onClick={pick} title="Sales over time, compared with the period before">
            {GRID}
            <XAxis dataKey="key" tickFormatter={(key) => axisLabel(unit, points.find((p) => p.key === key) || { key })} tick={TICK} tickLine={false} axisLine={{ stroke: 'var(--viz-grid)' }} minTickGap={28} interval="preserveStartEnd" />
            <YAxis tickFormatter={short} tick={TICK} tickLine={false} axisLine={false} width={46} />
            <Tooltip cursor={RULE} isAnimationActive={false} content={({ active, payload }) => {
              const p = active && payload?.[0]?.payload;
              return p ? <Tip title={pointName(unit, p)} rows={[...(p.sales === null ? [] : [{ name: `sales${p.soFar ? ' so far' : ''}`, value: rs(p.sales), color: 'var(--viz-now)' }, { name: 'paid', value: plural(p.bills, 'bill') }]), ...(p.before === null ? [] : [{ name: 'before', value: rs(p.before), color: 'var(--viz-before)' }])]} note={pick && p.sales !== null ? 'Click to open this day' : undefined} /> : null;
            }} />
            <Line dataKey="before" type="linear" stroke="var(--viz-before)" strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'var(--color-surface)', strokeWidth: 2 }} isAnimationActive={false} />
            <Area dataKey="sales" type="linear" stroke="var(--viz-now)" strokeWidth={2} fill="var(--viz-now)" fillOpacity={0.1} dot={points.length === 1 ? { r: 4 } : false} activeDot={{ r: 5, stroke: 'var(--color-surface)', strokeWidth: 2 }} isAnimationActive={!calm()} animationDuration={450} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="flex flex-wrap gap-x-6 gap-y-1 mt-3 text-sm text-muted"><Key color="var(--viz-now)">This period</Key>{points.some((p) => p.before !== null) && <Key color="var(--viz-before)">{unit === 'hour' ? 'Same weekday before' : 'Same weekdays before'}</Key>}</figcaption>
    </figure>
  );
};

/** Columns for one measure, such as minutes by hour or portions by day. */
export const Columns = ({ points, x, y, name, tip, height = 200, format = num, title }) => (
  <div style={{ height }}>
    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 500, height }}>
      <ComposedChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} title={title}>
        {GRID}
        <XAxis dataKey={x} tick={TICK} tickLine={false} axisLine={{ stroke: 'var(--viz-grid)' }} minTickGap={20} />
        <YAxis tick={TICK} tickLine={false} axisLine={false} width={36} allowDecimals={false} tickFormatter={short} />
        <Tooltip cursor={{ fill: 'var(--viz-grid)' }} isAnimationActive={false} content={({ active, payload }) => {
          const p = active && payload?.[0]?.payload;
          return p ? <Tip title={tip.title(p)} rows={[{ name, value: format(p[y]), color: 'var(--viz-now)' }]} note={tip.note?.(p)} /> : null;
        }} />
        <Bar dataKey={y} fill="var(--viz-now)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={!calm()} animationDuration={350} />
      </ComposedChart>
    </ResponsiveContainer>
  </div>
);

/** Each dish by how often it sells and what a portion leaves. */
export const DishMap = ({ dishes, limits, group, onPick }) => {
  const known = useMemo(() => dishes.filter((d) => d.group), [dishes]);
  const lit = (d) => !group || (group === 'losing' ? d.margin < 0 : d.group === group);
  // Names only where they help: the chosen group, or the biggest earners.
  const named = new Set([...known].filter(lit).sort((a, b) => b.margin - a.margin).slice(0, group ? 6 : 4).map(dishName));
  const most = Math.max(...known.map((d) => d.qty));
  const dot = ({ cx, cy, payload: d }) => (
    <g className="cursor-pointer" onClick={() => onPick(d)}>
      <circle cx={cx} cy={cy} r={14} fill="transparent" />
      <circle cx={cx} cy={cy} r={6} fill={lit(d) ? 'var(--viz-now)' : 'var(--viz-before)'} fillOpacity={lit(d) ? 1 : 0.45} stroke="var(--color-surface)" strokeWidth={2} />
      {named.has(dishName(d)) && <text x={d.qty > most * 0.7 ? cx - 11 : cx + 11} y={cy + 4} textAnchor={d.qty > most * 0.7 ? 'end' : 'start'} fontSize={12} fill="var(--color-soft-white)" stroke="var(--color-surface)" strokeWidth={5} strokeLinejoin="round" paintOrder="stroke">{dishName(d)}</text>}
    </g>
  );
  return (
    <figure>
      <p className="text-sm text-muted mb-1">Left after ingredients, for each portion</p>
      <div className="h-[340px] xl:h-[570px]">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 340 }}>
          <ScatterChart margin={{ top: 12, right: 16, bottom: 4, left: 0 }} title="Dishes by portions sold and what each portion leaves">
            <CartesianGrid stroke="var(--viz-grid)" />
            <XAxis type="number" dataKey="qty" tick={TICK} tickLine={false} axisLine={{ stroke: 'var(--viz-grid)' }} tickFormatter={short} domain={[0, 'auto']} />
            <YAxis type="number" dataKey="portionMargin" tick={TICK} tickLine={false} axisLine={false} width={50} tickFormatter={short} domain={['auto', 'auto']} />
            <ReferenceLine x={limits.popular} stroke="var(--viz-axis)" strokeWidth={1.5} strokeDasharray="6 4" />
            <ReferenceLine y={limits.averageMargin} stroke="var(--viz-axis)" strokeWidth={1.5} strokeDasharray="6 4" />
            <Tooltip cursor={false} isAnimationActive={false} content={({ active, payload }) => {
              const d = active && payload?.[0]?.payload;
              return d ? <Tip title={dishName(d)} rows={[{ name: 'left a portion', value: rs(d.portionMargin) }, { name: 'sold', value: num(d.qty) }, { name: 'left in all', value: rs(d.margin) }]} note="Click for details" /> : null;
            }} />
            <Scatter data={known} shape={dot} isAnimationActive={false} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-muted"><span>Dashed lines: {Math.ceil(limits.popular).toLocaleString('en-US')} portions counts as popular, {rs(limits.averageMargin)} is your average</span><span>Portions sold</span></figcaption>
    </figure>
  );
};

/** When the restaurant is busy. Arrow keys move over the hours. */
export const BusyMap = ({ busy }) => {
  const [at, setAt] = useState(null);
  const { hours, rows } = busy;
  const most = Math.max(...rows.flatMap((r) => r.cells.map((c) => c.sales)), 0);
  if (!most) return <p className="text-sm text-muted py-10 text-center">There are no whole days in this period yet.</p>;
  const best = rows.flatMap((r, row) => r.cells.map((c, col) => ({ ...c, row, col }))).sort((a, b) => b.sales - a.sales)[0];
  const { row, col } = at || best;
  const cell = rows[row]?.cells[col] ? { ...rows[row].cells[col], row, col } : best;
  const hour = (h) => `${String(h).padStart(2, '0')}:00`;
  const onKeyDown = (e) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    setAt({ row: Math.min(rows.length - 1, Math.max(0, cell.row + step[0])), col: Math.min(hours.length - 1, Math.max(0, cell.col + step[1])) });
  };
  const shade = (sales) => (sales <= 0 ? 'var(--viz-grid)' : `color-mix(in oklab, var(--viz-now) ${Math.round(14 + (sales / most) * 86)}%, var(--color-surface))`);
  return (
    <figure>
      <p className="mb-4 text-sm text-muted" role="status"><span className="block text-xl font-semibold text-soft-white">{rows[cell.row].name}, {hour(hours[cell.col])}</span>{at ? '' : 'Your busiest hour. '}Usually {rs(cell.sales)} from {plural(cell.bills, 'bill')}</p>
      <div tabIndex={0} role="application" aria-label="Sales by weekday and hour. Use the arrow keys." onKeyDown={onKeyDown} onMouseLeave={() => setAt(null)} className="overflow-x-auto rounded">
        <div className="grid gap-0.5 min-w-max sm:min-w-0" style={{ gridTemplateColumns: `2.25rem repeat(${hours.length}, minmax(1.15rem, 1fr))` }}>
          {rows.map((r, i) => [
            <span key={r.name} className="sticky left-0 z-10 bg-surface text-sm text-muted self-center">{r.name.slice(0, 3)}</span>,
            ...r.cells.map((c, j) => <span key={`${r.name}-${j}`} onMouseEnter={() => setAt({ row: i, col: j })} onClick={() => setAt({ row: i, col: j })} className={`h-7 rounded-[3px] ${cell.row === i && cell.col === j ? 'outline-2 outline-soft-white -outline-offset-1' : ''}`} style={{ background: shade(c.sales) }} />),
          ])}
          <span className="sticky left-0 bg-surface" />
          {hours.map((h, j) => <span key={h} className="text-xs text-muted text-center tabular-nums">{hours.length > 14 && j % 2 ? '' : h}</span>)}
        </div>
      </div>
      <figcaption className="flex items-center gap-2 mt-3 text-sm text-muted">Quiet<span aria-hidden="true" className="h-2 w-24 rounded-full" style={{ background: 'linear-gradient(to right, color-mix(in oklab, var(--viz-now) 14%, var(--color-surface)), var(--viz-now))' }} />Busy</figcaption>
    </figure>
  );
};

/** The shape of a period, small enough for a table. */
export const Spark = ({ values }) => {
  const most = Math.max(...values, 1); const step = 100 / Math.max(1, values.length - 1);
  return <svg aria-hidden="true" viewBox="0 0 100 24" preserveAspectRatio="none" className="w-24 h-6"><polyline points={values.map((v, i) => `${i * step},${22 - (Math.max(v, 0) / most) * 20}`).join(' ')} fill="none" stroke="var(--viz-now)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg>;
};
