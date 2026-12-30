import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import api, { socket } from '../services/api';
import OrderCard, { Column } from '../components/OrderCard';
import PageTitle from '../components/PageTitle';
import Pager from '../components/Pager';
import { Chips, LoadError } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { actionLabel, stepsOf, useOrderActions } from '../hooks/useOrderActions';
import { mayOpen } from '../utils/pageAccess';
import { spaced } from '../utils/spaced';
import { customerName, errorText, isLate, orderName, orderPath, orderType, rupees, statusBadge, statusLabel } from '../utils/orderText';

const COLUMNS = [
  { key: 'new', title: 'New', colour: 'var(--color-info)', statuses: ['PENDING', 'RECEIVED'] },
  { key: 'kitchen', title: 'Cooking', colour: 'var(--color-brand)', statuses: ['PREPARING', 'COOKED', 'PACKED'] },
  { key: 'ready', title: 'Ready', colour: 'var(--color-gold)', statuses: ['READY_FOR_DELIVERY', 'DISPATCHED'] },
  { key: 'out', title: 'On the way', colour: 'var(--color-edge)', statuses: ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED'] },
];
const TYPES = [['', 'All types'], ['delivery', 'Delivery'], ['pickup', 'Pickup'], ['counter', 'Counter and tables']];
const STATUSES = [['', 'All'], ['new', 'New'], ['kitchen', 'Cooking'], ['ready', 'Ready'], ['out', 'On the way'], ['failed', 'Not delivered'], ['DELIVERED', 'Delivered'], ['CANCELLED', 'Cancelled']];

/** All that can be done with an order in its row. */
const RowActions = ({ order, actions }) => (
  <div className="flex flex-wrap lg:justify-end gap-2">
    {stepsOf(order).map((to) => <button key={to} type="button" disabled={actions.busy} onClick={() => actions.moveTo(order, to)} className="dx-btn-ghost dx-small">{actionLabel(order, to)}</button>)}
    {order.mayAssignRider && <button type="button" disabled={actions.busy} onClick={() => actions.chooseRider(order)} className="dx-btn-ghost dx-small">{order.status === 'DELIVERY_FAILED' ? 'Send again' : order.rider ? 'Change rider' : 'Choose rider'}</button>}
    {order.nextStatuses?.includes('DELIVERY_FAILED') && <button type="button" disabled={actions.busy} onClick={() => actions.reportFailed(order)} className="dx-btn-ghost dx-small">Not delivered</button>}
    {order.nextStatuses?.includes('CANCELLED') && <button type="button" disabled={actions.busy} onClick={() => actions.cancel(order)} className="dx-btn-danger dx-small">Cancel</button>}
  </div>
);

/** On the board: the one next step. Everything else is on the order's page. */
const NextStep = ({ order, actions }) => {
  if (order.mayAssignRider && ['READY_FOR_DELIVERY', 'DISPATCHED', 'DELIVERY_FAILED'].includes(order.status)) return <button type="button" disabled={actions.busy} onClick={() => actions.chooseRider(order)} className="dx-btn-ghost w-full">{order.status === 'DELIVERY_FAILED' ? 'Send again' : 'Choose rider'}</button>;
  if (stepsOf(order).includes('DELIVERED') && orderType(order) !== 'Delivery' && !order.isPaid) return <Link to={order.paymentStatus === 'pending' ? '/payments' : order.table ? `/tables?table=${order.table?._id || order.table}` : '/counter'} className="dx-btn-ghost w-full">{order.paymentStatus === 'pending' ? 'Check payment' : 'Take payment'}</Link>;
  const steps = stepsOf(order).filter((to) => !(to === 'DELIVERED' && orderType(order) === 'Delivery'));
  const to = steps.includes('PREPARING') ? 'PREPARING' : steps[0];
  return to ? <button type="button" disabled={actions.busy} onClick={() => actions.moveTo(order, to)} className="dx-btn-ghost w-full">{actionLabel(order, to)}</button> : null;
};

const OrderManagement = () => {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const found = params.get('search') || '';
  const view = found || params.get('view') === 'list' ? 'list' : 'board';
  const [data, setData] = useState(null); // { view, orders, page, pages, total, counts }
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ status: '', type: '', from: '', to: '' });
  const [searchText, setSearchText] = useState(found);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [column, setColumn] = useState('new'); // phones show one column
  const latest = useRef(0);

  // The bar at the top may look for something else while this page is open.
  const [lastFound, setLastFound] = useState(found);
  if (found !== lastFound) { setLastFound(found); if (found !== searchText.trim()) setSearchText(found); setPage(1); }

  const load = useCallback(() => {
    const request = ++latest.current;
    const query = view === 'board' ? { status: 'new,kitchen,ready,out,failed', limit: 100, page: 1 } : { page, limit };
    if (filters.type) query.type = filters.type;
    if (view === 'list') {
      if (filters.status) query.status = filters.status;
      if (found) query.search = found;
      if (filters.from) query.from = new Date(`${filters.from}T00:00:00`).toISOString();
      if (filters.to) query.to = new Date(`${filters.to}T23:59:59.999`).toISOString();
    }
    return api.get('/orders', { params: query }).then((res) => {
      if (request !== latest.current) return; // a newer request is on its way
      setData({ ...res.data, view });
      if (view === 'list' && page > res.data.pages) setPage(res.data.pages);
      setError('');
    }).catch((err) => { if (request === latest.current) setError(errorText(err, 'Could not load orders.')); });
  }, [view, page, limit, filters, found]);

  useEffect(() => {
    load();
    const refresh = spaced(load);
    const poll = setInterval(load, 30000); // when live updates are not available
    socket.on('orderUpdate', refresh);
    socket.on('newOrder', refresh);
    return () => { refresh.stop(); clearInterval(poll); socket.off('orderUpdate', refresh); socket.off('newOrder', refresh); };
  }, [load]);

  useEffect(() => {
    if (searchText.trim() === found) return undefined;
    const timer = setTimeout(() => setParams(searchText.trim() ? { view: 'list', search: searchText.trim() } : { view: 'list' }, { replace: true }), 400);
    return () => clearTimeout(timer);
  }, [searchText, found, setParams]);

  const actions = useOrderActions(load);
  const setFilter = (change) => { setFilters((old) => ({ ...old, ...change })); setPage(1); };
  const shown = data?.view === view ? data : null;
  const columns = COLUMNS.map((c) => ({ ...c, orders: (shown?.orders || []).filter((o) => c.statuses.includes(o.status)).sort((a, b) => isLate(b) - isLate(a) || new Date(a.createdAt) - new Date(b.createdAt)) }));

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Orders" actions={mayOpen(can, '/counter') && <Link to="/counter" className="dx-btn-primary"><Plus className="w-5 h-5" aria-hidden="true" />New order</Link>}>Follow orders and move each one to its next step.</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Chips label="View" options={[['board', 'Board'], ['list', 'List']]} value={view} onChange={(next) => { setSearchText(''); setPage(1); setParams(next === 'list' ? { view: 'list' } : {}); }} />
        <Chips label="Order type" options={TYPES} value={filters.type} onChange={(type) => setFilter({ type })} />
      </div>

      {view === 'board' && (
        <>
          <Chips label="Column" className="md:hidden" options={columns.map((c) => [c.key, `${c.title} ${c.orders.length}`])} value={column} onChange={setColumn} />
          {!shown ? (!error && <div role="status" className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">{[0, 1, 2, 3].map((n) => <div key={n} className="dx-skeleton h-72" />)}<span className="sr-only">Loading orders…</span></div>) : (
            <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
              {columns.map((c) => <div key={c.key} className={column === c.key ? 'min-w-0' : 'min-w-0 max-md:hidden'}><Column title={c.title} count={c.orders.length} colour={c.colour}>{c.orders.map((order) => <OrderCard key={order._id} order={order}><NextStep order={order} actions={actions} /></OrderCard>)}</Column></div>)}
            </div>
          )}
          {shown && shown.total > shown.orders.length && <p role="status" className="text-sm text-soft">The board shows the newest {shown.orders.length} of {shown.total} open orders. The list has all of them.</p>}
        </>
      )}

      {view === 'list' && (
        <>
          <Chips label="Filter by status" options={STATUSES.map(([id, text]) => [id, id === 'failed' && shown?.counts?.failed > 0 ? `${text} ${shown.counts.failed}` : text])} value={filters.status} onChange={(status) => setFilter({ status })} />
          <div className="grid sm:grid-cols-[1fr_auto_auto] gap-3">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-soft" aria-hidden="true" />
              <input type="search" aria-label="Search by order number, name or phone" placeholder="Order number, name or phone" value={searchText} onChange={(e) => setSearchText(e.target.value)} className="dx-input !pl-11" />
            </div>
            <input type="date" aria-label="From date" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter({ from: e.target.value })} className="dx-input" />
            <input type="date" aria-label="To date" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter({ to: e.target.value })} className="dx-input" />
          </div>
          <div className="dx-card overflow-hidden">
            <div className="dx-table-wrap">
              <table className="w-full text-left">
                <caption className="sr-only">Orders with their status and next steps</caption>
                <thead><tr>{['Order', 'Total', 'Status', 'Next step'].map((name, i) => <th key={name} scope="col" className={`py-3 px-4 ${i === 3 ? 'lg:text-right' : ''}`}>{name}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {!shown ? <tr><td colSpan="4" className="p-6">{!error && <div role="status" className="dx-skeleton h-24"><span className="sr-only">Loading orders…</span></div>}</td></tr>
                    : shown.orders.length === 0 ? <tr><td colSpan="4" className="dx-empty">No orders match.</td></tr>
                      : shown.orders.map((order) => (
                        <tr key={order._id}>
                          <td className="px-4 py-3"><Link to={orderPath(order)} state={{ order }} className="inline-flex items-center min-h-11 font-bold hover:underline underline-offset-4">{orderName(order)}</Link><p className="text-sm text-soft dx-break">{customerName(order)} · {orderType(order)}</p><p className="text-[13px] text-soft">{new Date(order.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}</p></td>
                          <td className="px-4 py-3 font-semibold whitespace-nowrap">{rupees(order.totalPrice)}<p className="text-[13px] text-soft font-normal">{order.isPaid ? 'Paid' : order.paidAmount > 0 ? `${rupees(order.paidAmount)} paid` : 'Not paid'}</p></td>
                          <td className="px-4 py-3"><span className={`dx-badge ${statusBadge(order.status)}`}>{statusLabel(order.status)}</span></td>
                          <td className="px-4 py-3"><RowActions order={order} actions={actions} /></td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
            {shown && <Pager page={shown.page} pages={shown.pages} total={shown.total} onPage={setPage}>
              <label className="flex items-center gap-2 text-sm text-soft">Show
                <select value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} className="dx-input !w-auto">{[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
            </Pager>}
          </div>
        </>
      )}
      {actions.dialogs}
    </div>
  );
};

export default OrderManagement;
