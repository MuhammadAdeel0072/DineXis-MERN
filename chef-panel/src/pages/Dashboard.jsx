import { useCallback, useEffect, useState } from 'react';
import { Check, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, LoadError, Loading } from '../components/ui';
import { useNow } from '../hooks/useNow';
import { useOrderContext } from '../hooks/useOrderContext';
import { getKitchenStats } from '../services/api';
import { dishesText, isCooking, isDone, isLate, isNew, limitOf, nameOf, placeOf, waitOf } from '../utils/orderText';

const Figure = ({ label, value, note, bad }) => (
  <div className="dx-card p-5 min-w-0"><p className="text-[15px] font-medium text-soft">{label}</p><p className="dx-num mt-1">{value}</p><p className={`text-sm mt-1 min-h-5 ${bad ? 'text-danger font-semibold' : 'text-soft'}`}>{note}</p></div>
);
const Stages = ({ stages }) => {
  const most = Math.max(...stages.map(([, n]) => n), 1);
  return (
    <ul className="flex items-end gap-3.5">
      {stages.map(([label, n]) => (
        <li key={label} className="flex-1 min-w-0 flex flex-col items-center gap-2">
          <span className="text-sm font-semibold">{n}</span>
          <span aria-hidden="true" className={`w-full rounded-t-[10px] rounded-b transition-[height] duration-500 ${label === 'Cooking' ? 'bg-brand' : 'bg-sand'}`} style={{ height: Math.max(4, (n / most) * 230) }} />
          <span className="text-[13px] font-medium text-soft">{label}</span>
        </li>
      ))}
    </ul>
  );
};
const Row = ({ icon: Icon, tone, title, text, end }) => (
  <li className="flex items-center gap-3.5 py-3">
    <span className={`dx-tile ${tone}`}><Icon className="w-5 h-5" aria-hidden="true" /></span>
    <div className="flex-1 min-w-0"><p className="font-semibold dx-break">{title}</p><p className="text-sm text-soft dx-break">{text}</p></div>
    {end}
  </li>
);

const Dashboard = () => {
  const { orders, loading, error, refreshOrders } = useOrderContext();
  const now = useNow();
  const [stats, setStats] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => getKitchenStats().then((data) => { setStats(data); setFailed(false); }, () => setFailed(true)), []);
  // The day's numbers change only when an order does.
  const steps = orders.map((order) => order._id + order.status).join();
  useEffect(() => { load(); }, [load, steps]);

  if (loading || (!stats && !failed)) return <Loading label="Loading the overview" count={4} height="h-32" className="grid grid-cols-2 lg:grid-cols-4 gap-4" />;
  if (error || !stats) return <LoadError title="The overview could not be loaded" message="Check the connection and try again." onRetry={() => { load(); refreshOrders(); }} />;

  const [fresh, cooking, ready] = [isNew, isCooking, isDone].map((test) => orders.filter(test));
  const late = orders.filter((order) => isLate(order, now)).sort((a, b) => waitOf(b, now) - waitOf(a, now));
  const cookedIn = (order) => Math.round((new Date(order.readyAt) - new Date(order.preparationStartTime)) / 60000);
  const last = ready.filter((order) => order.readyAt).sort((a, b) => new Date(b.readyAt) - new Date(a.readyAt)).slice(0, 4);
  return (
    <>
      <h1 className="sr-only">Overview</h1>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Figure label="Orders today" value={stats.totalToday ?? 0} note={`${fresh.length} not started`} />
        <Figure label="Cooking now" value={cooking.length} note={late.length ? `${late.length} late` : 'None late'} bad={late.length > 0} />
        <Figure label="Average cooking time" value={stats.avgPrepTime ? `${stats.avgPrepTime} min` : '–'} note={stats.avgPrepTime ? 'Of today’s finished orders' : 'Nothing finished yet today'} />
        <Figure label="Ready" value={ready.length} note="Waiting to be collected" />
      </div>
      <div className="grid gap-4 items-start md:grid-cols-2 lg:grid-cols-3">
        <Card title="Orders by stage"><Stages stages={[['New', fresh.length], ['Cooking', cooking.length], ['Ready', ready.length]]} /></Card>
        <Card title="Late now">
          {late.length === 0 ? <p className="text-soft mb-4">No order is late.</p> : (
            <ul className="divide-y divide-line mb-3">{late.slice(0, 4).map((order) => <Row key={order._id} icon={Clock} tone="!bg-danger-bg !text-danger" title={`${nameOf(order)} · ${placeOf(order)}`} text={`${waitOf(order, now)} min, limit ${limitOf(order)}`} end={<Link to={`/orders/${order._id}`} aria-label={`Open ${nameOf(order)}`} className="dx-btn-ghost dx-small">Open</Link>} />)}</ul>
          )}
          <Link to="/orders" className="dx-btn-primary dx-big">Go to the queue</Link>
        </Card>
        <Card title="Ready last">
          {last.length === 0 ? <p className="text-soft">Orders appear here once they are cooked.</p> : (
            <ul>{last.map((order) => <Row key={order._id} icon={Check} tone="!bg-ok-bg !text-ok" title={`${nameOf(order)}${order.preparationStartTime ? ` · ${cookedIn(order)} min` : ''}`} text={dishesText(order)} />)}</ul>
          )}
        </Card>
      </div>
    </>
  );
};

export default Dashboard;
