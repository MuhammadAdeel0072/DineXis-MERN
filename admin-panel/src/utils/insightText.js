// Words and numbers of the Insights pages.
import { dayName } from './moneyText';

/** Whole rupees: paisa only distract in a comparison. */
export const rs = (amount) => {
  if (amount === null || amount === undefined) return '–';
  const value = Math.round(amount);
  return `${value < 0 ? '−' : ''}Rs. ${Math.abs(value).toLocaleString('en-US')}`;
};
export const short = (n) => {
  const size = Math.abs(n); const minus = n < 0 ? '−' : '';
  if (size >= 1e6) return `${minus}${+(size / 1e6).toFixed(1)}M`;
  if (size >= 1e4) return `${minus}${+(size / 1e3).toFixed(size >= 1e5 ? 0 : 1)}K`;
  return `${minus}${Math.round(size).toLocaleString('en-US')}`;
};
export const num = (n) => (n === null || n === undefined ? '–' : (+Number(n).toFixed(1)).toLocaleString('en-US'));
export const pct = (share, digits = 0) => (share === null || share === undefined ? '–' : `${(share * 100).toFixed(digits)}%`);
export const minutes = (n) => {
  if (n === null || n === undefined) return '–';
  const whole = Math.round(n);
  return whole < 60 ? `${whole} min` : `${Math.floor(whole / 60)} h${whole % 60 ? ` ${whole % 60} min` : ''}`;
};
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

const DAY = { weekday: 'short', day: 'numeric', month: 'short' };
const DATE = { day: 'numeric', month: 'short' };
/** "1 to 28 Dec" */
export const span = ({ from, to }) => {
  if (from === to) return dayName(from, DAY);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${sameMonth ? Number(from.slice(8)) : dayName(from, DATE)} to ${dayName(to, DATE)}`;
};
export const axisLabel = (unit, point) => (unit === 'hour' ? point.label : dayName(point.key, DATE));
export const pointName = (unit, point) => {
  if (unit === 'hour') return `${point.label} to ${String((Number(point.label.slice(0, 2)) + 1) % 24).padStart(2, '0')}:00`;
  return unit === 'week' ? span({ from: point.key, to: point.to }) : dayName(point.key, DAY);
};

export const PERIODS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', '7 days'], ['28d', '4 weeks'], ['84d', '12 weeks'], ['month', 'This month'], ['custom', 'Custom']];
export const DEFAULT_PERIOD = '28d';

/** A kind of order keeps its name and colour on every page. */
export const CHANNELS = {
  'dine-in': { name: 'Dine-in', color: 'var(--viz-1)' },
  takeaway: { name: 'Takeaway', color: 'var(--viz-2)' },
  delivery: { name: 'Delivery', color: 'var(--viz-3)' },
  online: { name: 'Online pickup', color: 'var(--viz-4)' },
};
export const METHODS = { cash: 'Cash', Bank: 'Bank transfer', other: 'Not recorded' };

export const GROUPS = {
  star: { name: 'Sells well, earns well', tip: 'Best left as is. Never run out.' },
  thin: { name: 'Sells well, earns little', tip: 'A small price rise or a cheaper ingredient pays off quickly here.' },
  hidden: { name: 'Earns well, sells little', tip: 'Worth a better place on the menu, and a word from the waiters.' },
  weak: { name: 'Sells little, earns little', tip: 'Worth changing, or taking off the menu.' },
};
export const dishName = (d) => (d.variantName ? `${d.name} (${d.variantName})` : d.name);

/** Keeps the chosen period when going from one Insights page to another. */
export const withPeriod = (link, params) => {
  const [path, own = ''] = link.split('?');
  if (!path.startsWith('/insights')) return link;
  const next = new URLSearchParams(own);
  for (const key of ['period', 'from', 'to']) if (params.get(key) && !next.has(key)) next.set(key, params.get(key));
  const text = next.toString();
  return text ? `${path}?${text}` : path;
};
