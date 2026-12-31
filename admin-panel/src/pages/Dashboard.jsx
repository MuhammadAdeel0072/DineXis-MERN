import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, Boxes, CircleCheck, Clock, CreditCard, Truck } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api, { socket } from '../services/api';
import PageTitle from '../components/PageTitle';
import { Card, Chips, Donut, Item, Kpi, LoadError, Pairs, Progress } from '../components/ui';
import { useBranches } from '../hooks/useBranches';
import { spaced } from '../utils/spaced';
import { amountText } from '../utils/stockText';
import { differenceText } from '../utils/moneyText';
import { errorText, isLate, orderName, rupees, waitOf } from '../utils/orderText';
import { useNewest } from '../hooks/useNewest';

const PERIODS = [['today', 'Today'], ['7d', 'Week'], ['28d', 'Month']];
const WORDS = { today: ['Sales today', 'last'], '7d': ['Sales in 7 days', 'the 7 days before'], '28d': ['Sales in 28 days', 'the 28 days before'] };
const title = () => { const now = new Date(); const h = now.getHours(); return `${now.toLocaleDateString('en-GB', { weekday: 'long' })} ${h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}`; };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "12% above last Tuesday", or nothing when there is nothing to compare with. */
const against = ({ now, before }, period) => {
  if (!(before > 0)) return '';
  const than = period === 'today' ? `last ${new Date().toLocaleDateString('en-GB', { weekday: 'long' })}` : WORDS[period][1];
  const share = Math.round((now / before - 1) * 100);
  return share === 0 ? `Same as ${than}` : `${Math.abs(share)}% ${share > 0 ? 'above' : 'below'} ${than}`;
};

/** What someone has to do now. Every line opens the page where it is done. */
const needs = ({ open, failed, payments, stock, shifts }) => {
  const late = (open?.orders || []).filter(isLate).sort((a, b) => waitOf(b) - waitOf(a));
  const low = (stock?.ingredients || []).filter((i) => i.isLow && i.inUse).sort((a, b) => a.quantity / (a.lowAt || 1) - b.quantity / (b.lowAt || 1));
  return [
    late.length && { key: 'late', icon: Clock, tone: 'error', title: `${plural(late.length, 'order')} ${late.length === 1 ? 'is' : 'are'} late`, text: late.slice(0, 2).map((o) => `${orderName(o)} has waited ${waitOf(o)} min`).join(', '), to: '/orders', action: 'Open orders' },
    failed?.total > 0 && { key: 'failed', icon: Truck, tone: 'error', title: `${plural(failed.total, 'order')} not delivered`, text: failed.orders.slice(0, 2).map(orderName).join(', '), to: '/orders', action: 'Open orders' },
    payments?.total > 0 && { key: 'transfers', icon: CreditCard, tone: 'warning', title: `${plural(payments.total, 'transfer')} to check`, text: `${rupees(payments.payments.reduce((sum, p) => sum + (p.amount ?? 0), 0))} through ${[...new Set(payments.payments.map((p) => p.method))].join(' and ')}`, to: '/payments', action: 'Check' },
    low.length && { key: 'stock', icon: Boxes, tone: 'warning', title: low.length === 1 ? `${low[0].name} is running low` : `${plural(low.length, 'ingredient')} are running low`, text: low.slice(0, 2).map((i) => `${i.name}, ${amountText(i.quantity, i.unit)} left`).join('; '), to: '/stock?tab=buying', action: 'Buy more' },
    ...(shifts?.shifts || []).map((s) => ({ key: s._id, icon: Banknote, tone: 'warning', title: `A cash drawer: ${differenceText(s.difference)}`, text: `${s.cashier?.firstName || 'The cashier'} ${s.reason ? 'explained it, waiting for approval' : 'has not explained it yet'}`, to: '/shifts', action: 'Review' })),
  ].filter(Boolean);
};

const SalesChart = ({ chart }) => {
  const points = chart.points.map((p) => ({ ...p, name: p.label || new Date(p.key).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }));
  const best = points.reduce((a, b) => (b.sales > (a?.sales || 0) ? b : a), null);
  if (!best) return <p className="dx-empty !py-10">Nothing sold yet. The line begins with the first paid order.</p>;
  return (
    <>
      <p className="mb-4"><span className="dx-h2">{rupees(best.sales)} {chart.unit === 'hour' ? `from ${best.name}` : `on ${best.name}`}</span> <span className="text-sm text-soft ml-1">{chart.unit === 'hour' ? 'busiest hour so far' : 'the best day'}</span></p>
      <div className="h-[190px]" role="img" aria-label={`Sales: ${points.map((p) => `${p.name} ${rupees(p.sales)}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: 'var(--color-soft)', fontSize: 13 }} minTickGap={28} />
            <YAxis hide domain={[0, 'dataMax']} />
            <Tooltip cursor={{ stroke: 'var(--color-edge)' }} content={({ active, payload }) => (active && payload?.[0] ? <p className="dx-card shadow-float px-3 py-2 text-sm"><strong>{rupees(payload[0].payload.sales)}</strong> {payload[0].payload.name}</p> : null)} />
            <Area type="linear" dataKey="sales" stroke="var(--color-brand)" strokeWidth={3} fill="var(--color-brand)" fillOpacity={0.08} isAnimationActive={false} dot={points.length === 1} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </>
  );
};

const Dashboard = () => {
  const [period, setPeriod] = useState('today');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const { branches, chosen } = useBranches();
  const place = branches.find((b) => b._id === chosen)?.name || (branches.length > 1 ? 'All branches' : branches[0]?.name);

  const newest = useNewest();
  const load = useCallback(() => {
    const isNewest = newest();
    const get = (path, params) => api.get(path, { params }).then((res) => res.data);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const since = today.toISOString();
    // One part that cannot be loaded must not hide the others.
    const maybe = (request) => request.catch(() => null);
    return Promise.all([
      get('/analytics/overview', { period }), get('/analytics/dashboard'),
      maybe(get('/orders', { status: 'new,kitchen', limit: 100 })), maybe(get('/orders', { status: 'failed', limit: 2 })),
      maybe(get('/orders', { status: 'DELIVERED', from: since, limit: 1 })), maybe(get('/orders', { status: 'CANCELLED', from: since, limit: 1 })),
      maybe(get('/payments', { status: 'pending', limit: 100 })), maybe(get('/stock/ingredients')), maybe(get('/shifts', { status: 'review', limit: 3 })), maybe(get('/products')),
    ]).then(([sales, stats, open, failed, delivered, cancelled, payments, stock, shifts, products]) => {
      if (!isNewest()) return;
      setData({ period, sales, stats, open, failed, delivered, cancelled, payments, stock, shifts, products });
      setError('');
    }).catch((err) => { if (isNewest()) setError(errorText(err, 'The dashboard could not be loaded. Check your connection.')); });
  }, [period, newest]);

  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 60000);
    const live = spaced(load);
    const events = ['orderUpdate', 'incomingOrder', 'reservationUpdated', 'subscription_updated', 'subscription_created'];
    events.forEach((name) => socket.on(name, live));
    return () => { clearInterval(timer); live.stop(); events.forEach((name) => socket.off(name, live)); };
  }, [load]);

  const head = <PageTitle title={title()} actions={<Chips label="Period" options={PERIODS} value={period} onChange={setPeriod} />}>{[place, 'updates by itself'].filter(Boolean).join(' · ')}</PageTitle>;
  if (!data) return <div className="space-y-6">{head}{error ? <LoadError message={error} onRetry={load} /> : <div role="status" className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">{[0, 1, 2, 3].map((n) => <div key={n} className="dx-skeleton h-28" />)}<span className="sr-only">Loading dashboard…</span></div>}</div>;

  const { sales, stats, products } = data;
  const shown = data.period;
  const plans = stats.subscriptionStats || {};
  const counts = data.open?.counts || {};
  const openNow = ['new', 'kitchen', 'ready', 'out', 'failed'].reduce((sum, key) => sum + (counts[key] || 0), 0);
  const todo = needs(data);
  const missing = [data.open, data.payments, data.stock, data.shifts].some((part) => !part);
  const best = [...sales.bestSellers].sort((a, b) => b.qty - a.qty).slice(0, 4);
  const most = Math.max(...best.map((d) => d.qty), 1);
  const difference = Math.round(sales.averageBill.now - sales.averageBill.before);
  const orders = [['Delivered', data.delivered?.total || 0, 'var(--color-ok)'], ['Cooking', counts.kitchen || 0, 'var(--color-brand)'], ['New', counts.new || 0, 'var(--color-info)'], ['Ready', counts.ready || 0, 'var(--color-gold)'], ['On the way', counts.out || 0, 'var(--color-edge)'], ['Cancelled', data.cancelled?.total || 0, 'var(--color-danger)']];
  return (
    <div className="space-y-[22px]">
      {head}
      {error && <LoadError message={`${error} These are the last figures.`} onRetry={load} />}
      <div className={`grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 transition-opacity ${shown === period ? '' : 'opacity-60'}`}>
        <Kpi label={WORDS[shown][0]} value={rupees(Math.round(sales.sales.now))} note={against(sales.sales, shown)} />
        {shown === 'today' ? <Kpi label="Orders today" value={stats.ordersToday.toLocaleString()} note={`${openNow} open now`} /> : <Kpi label="Paid orders" value={sales.bills.now.toLocaleString()} note={against(sales.bills, shown)} />}
        <Kpi label="Average order" value={rupees(Math.round(sales.averageBill.now))} note={sales.averageBill.before > 0 ? (difference === 0 ? 'Same as before' : `${rupees(Math.abs(difference))} ${difference > 0 ? 'above' : 'below'} ${shown === 'today' ? 'the same day last week' : WORDS[shown][1]}`) : ''} />
        <Kpi label="Active meal plans" value={plans.active || 0} note={`${plans.expiring || 0} end soon, ${plans.paused || 0} paused`} />
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-[22px] items-start">
        <div className="space-y-[22px] min-w-0">
          <Card title="Needs you now">
            {todo.length ? <ul className="divide-y divide-line -my-2">{todo.map((t) => <li key={t.key}><Item icon={t.icon} tone={t.tone} title={t.title} end={<Link to={t.to} className="dx-btn-ghost dx-small">{t.action}</Link>}>{t.text}</Item></li>)}</ul>
              : <Item icon={CircleCheck} tone="success" title={missing ? 'Nothing found so far' : 'Nothing needs you now'}>{missing ? 'A part of this list could not be loaded. It is tried again every minute.' : 'Late orders, transfers, low stock and cash drawers appear here.'}</Item>}
          </Card>
          <Card title={sales.chart.unit === 'hour' ? 'Sales by hour' : 'Sales by day'}><SalesChart chart={sales.chart} /></Card>
        </div>
        <div className="space-y-[22px] min-w-0">
          <Card title="Orders today">
            <div className="flex items-center gap-[18px]"><Donut parts={orders} /><ul className="space-y-1.5 text-sm">{orders.map(([name, count, colour]) => <li key={name} className="flex items-center gap-2"><span aria-hidden="true" className="w-2.5 h-2.5 rounded-[3px]" style={{ background: colour }} />{name} {count}</li>)}</ul></div>
          </Card>
          <Card title={shown === 'today' ? 'Popular today' : 'Popular'}>
            {!best.length && <p className="text-soft text-[15px]">No dishes sold yet.</p>}
            <ul className="space-y-3">{best.map((d) => {
              const image = products?.find?.((p) => p._id === d.product)?.image;
              return (
                <li key={`${d.product}${d.variantName || ''}`} className="flex items-center gap-3">
                  {image ? <img src={image} alt="" width="46" height="46" loading="lazy" className="w-[46px] h-[46px] shrink-0 rounded-full object-cover" /> : <span className="w-[46px] h-[46px] shrink-0 rounded-full bg-sand" />}
                  <div className="flex-1 min-w-0"><p className="text-sm font-semibold mb-1.5 dx-break">{d.name}{d.variantName ? `, ${d.variantName}` : ''}</p><Progress share={d.qty / most} /></div>
                  <span className="font-semibold w-8 text-right">{d.qty}<span className="sr-only"> sold</span></span>
                </li>
              );
            })}</ul>
          </Card>
          <Card title="All time"><Pairs rows={[['Total sales', rupees(Math.round(stats.totalSales || 0))], ['Accounts', (stats.totalUsers || 0).toLocaleString()], ['Meal plan sales', rupees(plans.revenue || 0)]]} /></Card>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
