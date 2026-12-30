import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { socket } from '../services/api';
import PageTitle from '../components/PageTitle';
import Pager from '../components/Pager';
import { Bars, Card, Chips, Donut, Kpi, Notice, Pairs, Rows } from '../components/ui';
import { LoadError, Loading } from '../components/stock/parts';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { CHANNELS, pct, rs, short, span } from '../utils/insightText';
import { accountName, dayName, download, money } from '../utils/moneyText';

const REPORTS = [['sales', 'Sales'], ['staff', 'Staff'], ['finance', 'Financial'], ['daily', 'Daily closing']];
const urlOf = (type) => `/reports/${type === 'daily' ? 'daily-closing' : type}`;
const dateText = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const paidText = (o) => (o.status === 'CANCELLED' ? ['Cancelled', 'dx-badge-error'] : o.refundedAmount > 0 ? ['Refunded', ''] : o.isPaid ? ['Paid', 'dx-badge-success'] : o.paidAmount > 0 ? ['Partly paid', 'dx-badge-warning'] : ['Not paid', 'dx-badge-warning']);
const Badge = ({ of: [text, tone] }) => <span className={`dx-badge ${tone}`}>{text}</span>;

/** Up to eight bars: days become weeks, hours become blocks. */
const barsOf = ({ unit, points }, onRange) => {
  const size = points.length <= 10 ? 1 : unit === 'day' ? 7 : Math.ceil(points.length / 8);
  const bars = [];
  for (let i = 0; i < points.length; i += size) {
    const part = points.slice(i, i + size).filter((p) => p.sales !== null);
    if (part.length) {
      const [from, last] = [part[0], part.at(-1)];
      const value = part.reduce((sum, p) => sum + p.sales, 0);
      const name = unit === 'hour' ? from.label : span({ from: from.key, to: last.to || last.key });
      bars.push({
        key: from.key, value, text: short(value), title: `${name}, ${rs(value)}`,
        name: unit === 'hour' ? name : size === 1 && unit === 'day' ? dayName(from.key, { weekday: 'short', day: 'numeric' }) : name,
        ...(unit !== 'hour' && { onClick: () => onRange({ startDate: from.key, endDate: last.to || last.key }) }),
      });
    }
  }
  const best = Math.max(...bars.map((b) => b.value));
  return bars.map((b) => ({ ...b, current: best > 0 && b.value === best }));
};
const COLOURS = { delivery: 'var(--viz-1)', 'dine-in': 'var(--color-gold)', takeaway: 'var(--viz-2)', online: 'var(--color-edge)' };

const Sales = ({ data, dates, onRange }) => {
  // The charts need both days; "All time" shows the figures only.
  const chart = useLoad(dates.startDate && dates.endDate ? `/analytics/sales?period=custom&from=${dates.startDate}&to=${dates.endDate}` : null, 'The charts could not be loaded.');
  const shown = dates.startDate && dates.endDate && chart.data;
  const change = shown && shown.sales.before > 0 ? (shown.sales.now - shown.sales.before) / shown.sales.before : null;
  const guests = shown ? shown.channels.filter((c) => c.sales.now > 0) : [];
  const total = guests.reduce((sum, c) => sum + c.sales.now, 0);
  return (
    <>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
        <Kpi label="Sales" value={rs(data.totalSales)} note={change === null ? 'after tax and refunds' : `${pct(Math.abs(change))} ${change < 0 ? 'below' : 'above'} the period before`} />
        <Kpi label="Orders" value={data.orderCount.toLocaleString()} note={`${data.paidOrders} paid`} />
        <Kpi label="Average paid order" value={data.paidOrders ? rs(data.totalSales / data.paidOrders) : '–'} note="after tax and refunds" />
        <Kpi label="Refunds" value={rs(data.refunds)} note={data.received > 0 ? `${pct(data.refunds / data.received, 1)} of money received` : 'nothing was received'} />
      </div>
      {chart.error && <LoadError error={chart.error} load={chart.load} />}
      {shown && (
        <div className="grid lg:grid-cols-[1fr_320px] gap-5 items-start">
          <Card title={shown.chart.unit === 'hour' ? 'Sales by hour' : 'Sales over time'}>
            {data.totalSales > 0 ? <Bars height={210} bars={barsOf(shown.chart, onRange)} /> : <p className="py-10 text-center text-soft">Nothing was sold in this period.</p>}
          </Card>
          <Card title="Where sales come from">
            {total > 0 ? <>
              <div className="flex justify-center mb-5"><Donut size={150} parts={guests.map((c) => [c.key, c.sales.now, COLOURS[c.key]])} /></div>
              <Pairs rows={guests.map((c) => [<span key={c.key} className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-3 h-3 rounded-sm" style={{ background: COLOURS[c.key] }} />{CHANNELS[c.key].name}</span>, pct(c.sales.now / total)])} />
            </> : <p className="text-soft">No sales yet.</p>}
          </Card>
        </div>
      )}
      <Card title="How it was paid">
        <Pairs className="max-w-xl" rows={[...Object.entries(data.paymentBreakdown || {}).map(([way, p]) => [`${accountName(way)}, ${p.count} ${p.count === 1 ? 'payment' : 'payments'}`, money(p.total)]), ['Tax for the tax office', money(-data.tax)], ['Refunds', money(-data.refunds)], ['Sales', money(data.totalSales), true]]} />
      </Card>
      <Paged label="Orders" cols="8rem 9rem 1fr 9rem 8rem 8rem" head={['Order', 'Date', 'Customer', 'Paid by', 'Amount>', 'Payment']}
        note={data.orders.length < data.orderCount && `The newest ${data.orders.length} of ${data.orderCount} orders. The figures above count all of them; the PDF and Excel files list more.`}
        items={data.orders.map((o) => ({ key: o.id, label: o.orderNumber, cells: [<strong key="n">{o.orderNumber}</strong>, dateText(o.createdAt), o.customerName || 'Guest', accountName(o.paymentMethod), money(o.totalPrice), <Badge key="b" of={paidText(o)} />] }))} />
    </>
  );
};

/** A long list in pages of ten. */
const Paged = ({ items, note, ...rows }) => {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / 10));
  const now = Math.min(page, pages);
  return (
    <Rows {...rows} items={items.slice((now - 1) * 10, now * 10)} empty="No entries in these dates. Try a wider range, or All time.">
      {note && <p className="px-5 pt-3 text-sm text-soft">{note}</p>}
      {pages > 1 && <Pager page={now} pages={pages} total={items.length} onPage={setPage} />}
    </Rows>
  );
};

const Staff = ({ data }) => (
  <Paged label="Staff" cols="1fr 7rem 6rem 8rem 6rem 6rem 6rem" head={['Name', 'Role', 'Orders>', 'Value>', 'Came>', 'Absent>', 'Late>']}
    items={data.map((s) => ({ key: s.id, label: s.name, cells: [<strong key="n" className="font-semibold">{s.name}</strong>, s.role && s.role[0].toUpperCase() + s.role.slice(1), s.ordersCount || 0, money(s.totalValue), s.attendance?.Present || 0, s.attendance?.Absent || 0, s.attendance?.Late || 0] }))} />
);

const Finance = ({ data }) => (
  <>
    <div className="grid sm:grid-cols-3 gap-3 md:gap-4">
      <Kpi label="Sales" value={money(data.totalIncome)} note="after tax and refunds" />
      <Kpi label="Expenses" value={money(data.totalExpenses)} />
      <Kpi label="Sales less expenses" value={money(data.netProfit)} />
    </div>
    <Notice>{data.note}</Notice>
    <Paged label="Expenses" cols="1fr 10rem 10rem 9rem" head={['What for', 'Category', 'Date', 'Amount>']} items={(data.expenseItems || []).map((e, i) => ({ key: i, label: e.title, cells: [<strong key="t" className="font-semibold">{e.title}</strong>, e.category, dateText(e.date), money(e.amount)] }))} />
  </>
);

const Daily = ({ data }) => (
  <>
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
      <Kpi label="Orders" value={data.totalOrders} />
      <Kpi label="Sales" value={money(data.totalSales)} note="after tax and refunds" />
      <Kpi label="Expenses" value={money(data.totalExpenses)} />
      <Kpi label="Sales less expenses" value={money(data.finalProfit)} />
    </div>
    <Notice>{data.note}</Notice>
    <Paged label="Orders and expenses" cols="1fr 11rem 9rem" head={['What', 'Kind', 'Amount>']}
      note={data.orders?.length < data.totalOrders && `The newest ${data.orders.length} of ${data.totalOrders} orders. The figures above count all of them.`}
      items={[
        ...(data.orders || []).map((o) => ({ key: `o${o.number}`, label: o.number, cells: [<strong key="n" className="font-semibold">{o.number}</strong>, <Badge key="b" of={{ PAID: ['Paid order', 'dx-badge-success'], CANCELLED: ['Cancelled order', 'dx-badge-error'] }[o.status] || ['Unpaid order', 'dx-badge-warning']} />, money(o.amount)] })),
        ...(data.expenses || []).map((e, i) => ({ key: `e${i}`, label: e.title, cells: [<strong key="n" className="font-semibold">{e.title}</strong>, <Badge key="b" of={['Expense', '']} />, money(e.amount)] })),
      ]} />
  </>
);
const VIEW = { sales: Sales, staff: Staff, finance: Finance, daily: Daily };

/** Sales, staff, money and closings of any dates, to read here or to download. */
const ReportManagement = () => {
  const { can } = useAuth();
  const [type, setType] = useState('sales');
  const [chosen, setChosen] = useState({ mode: 'month' }); // or { mode: 'all' | 'dates', startDate, endDate }
  const [exporting, setExporting] = useState('');
  const settings = useLoad('/settings', 'The report could not be loaded.');
  const today = settings.data?.businessDate;
  const month = today && { startDate: `${today.slice(0, 8)}01`, endDate: today };
  const dates = chosen.mode === 'month' ? month : { startDate: chosen.startDate || '', endDate: chosen.endDate || '' };
  const wrong = dates?.startDate && dates.endDate && dates.endDate < dates.startDate;
  const query = dates && new URLSearchParams(dates).toString();
  const { data, error, load } = useLoad(dates && !wrong ? `${urlOf(type)}?${query}` : null, 'This report could not be loaded. Check your connection and try again.');
  // An answer to another report must not be read as this one.
  const [shown, setShown] = useState({ type: null, data: null });
  if (data && shown.data !== data) setShown({ type, data });
  const ready = shown.data === data && shown.type === type && data;

  const refresh = useCallback(() => load(), [load]);
  useEffect(() => {
    const events = ['NEW_ORDER', 'adminAction', 'inventoryAlert'];
    events.forEach((name) => socket.on(name, refresh));
    return () => events.forEach((name) => socket.off(name, refresh));
  }, [refresh]);

  const mode = (id) => setChosen(id === 'dates' ? { mode: id, ...month } : { mode: id });
  const setDate = (key) => (e) => setChosen({ ...chosen, [key]: e.target.value });
  const save = async (format) => {
    setExporting(format);
    try {
      const name = `${type}-report${dates.startDate ? `-${dates.startDate}` : ''}${dates.endDate ? `-to-${dates.endDate}` : ''}.${format === 'excel' ? 'xlsx' : 'pdf'}`;
      await download(api, `/reports/export/${type}/${format}?${query}`, name);
      toast.success(`${format === 'excel' ? 'Excel' : 'PDF'} file downloaded`);
    } catch {
      toast.error('The file could not be made. Check your connection and try again.');
    } finally {
      setExporting('');
    }
  };
  const View = VIEW[type];
  const file = (format, text) => <button type="button" onClick={() => save(format)} disabled={Boolean(exporting) || wrong || !dates} aria-label={`Download this report as ${format === 'excel' ? 'an Excel file' : 'a PDF'}: ${text}`} className="dx-btn-ghost"><Download className="w-4 h-4" aria-hidden="true" />{exporting === format ? 'Preparing…' : text}</button>;
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Reports" actions={<>{file('pdf', 'PDF')}{file('excel', 'Excel')}</>}>{chosen.mode === 'all' ? 'Everything since the start' : dates?.startDate && dates.endDate && !wrong ? span({ from: dates.startDate, to: dates.endDate }) : 'Choose the dates.'}</PageTitle>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Chips label="Report" value={type} onChange={setType} options={REPORTS.filter(([id]) => id === 'sales' || can('owner'))} />
        <Chips label="Dates" value={chosen.mode} onChange={mode} options={[['month', 'This month'], ['all', 'All time'], ['dates', 'Pick dates']]} />
      </div>
      {chosen.mode === 'dates' && (
        <div className="grid grid-cols-2 md:flex gap-3">
          <div><label htmlFor="report-from" className="dx-label">From</label><input id="report-from" type="date" value={chosen.startDate || ''} onChange={setDate('startDate')} className="dx-input" /></div>
          <div><label htmlFor="report-to" className="dx-label">To</label><input id="report-to" type="date" min={chosen.startDate || undefined} aria-invalid={wrong || undefined} aria-describedby={wrong ? 'report-wrong' : undefined} value={chosen.endDate || ''} onChange={setDate('endDate')} className="dx-input" /></div>
        </div>
      )}
      {wrong && <p id="report-wrong" role="alert" className="text-danger text-sm">The end date must be on or after the start date.</p>}
      <LoadError error={error || settings.error} load={() => (settings.error ? settings.load() : load())} />
      {ready ? <View data={ready} dates={dates} onRange={(range) => setChosen({ mode: 'dates', ...range })} /> : !error && !settings.error && !wrong && <Loading />}
    </div>
  );
};

export default ReportManagement;
