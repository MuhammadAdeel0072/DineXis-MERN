import { Link, useSearchParams } from 'react-router-dom';
import { Bike, Check, ChevronRight, History, MapPin, PackageOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import BringBack from '../components/BringBack';
import { Line, Ltr } from '../components/parts';
import ReadyCard, { Facts } from '../components/ReadyCard';
import { Chips, Empty } from '../components/ui';
import { useAccept } from '../hooks/useAccept';
import { useRider } from '../hooks/useRider';
import { dateTime } from '../utils/dates';
import { addressOf, customerOf, isActive, nameOf, rupees } from '../utils/order';

const Stop = ({ order, n }) => {
  const { t } = useTranslation();
  const now = n === 1;
  return (
    <li className={`dx-card p-4 space-y-1.5 ${now ? '!border-2 !border-rust' : ''}`}>
      <div className="flex items-center justify-between gap-3"><span className={`dx-badge ${now ? 'dx-badge-brand' : ''}`}>{now ? t('Stop 1 · now') : t('Stop {{n}}', { n })}</span><Ltr className="font-bold">{nameOf(order)}</Ltr></div>
      <h2 className="dx-name dx-break">{addressOf(order) || t('No address was given')}</h2>
      <Facts order={order} before={[customerOf(order)]} />
      <Link to={`/orders/${order._id}`} aria-label={`${now ? t('Continue') : t('Open')} ${nameOf(order)}`} className={`${now ? 'dx-btn-primary' : 'dx-btn-ghost'} dx-big !mt-3`}>{now ? t('Continue') : t('Open')}</Link>
    </li>
  );
};

const Active = ({ orders }) => {
  const { t } = useTranslation();
  const km = Number(useRider().routeInfo.totalDistance);
  if (!orders.length) return <Empty icon={Bike} title={t('No delivery under way')}>{t('Accept a ready order to start.')}</Empty>;
  const stops = orders.length === 1 ? t('1 stop') : t('{{n}} stops', { n: orders.length });
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><p className="dx-num">{km > 0 ? `${stops}, ${t('{{n}} km', { n: km.toFixed(1) })}` : stops}</p>{orders.length > 1 && km > 0 && <p className="text-sm text-soft">{t('The nearest stop first')}</p>}</div>
        <Link to="/route" className="dx-btn-ghost dx-small"><MapPin className="w-4 h-4" aria-hidden="true" />{t('Map')}</Link>
      </div>
      <ol className="space-y-3">{orders.map((order, i) => <Stop key={order._id} order={order} n={i + 1} />)}</ol>
    </>
  );
};

const Past = ({ orders }) => {
  const { t } = useTranslation();
  if (!orders.length) return <Empty icon={History} title={t('Nothing delivered yet')}>{t('Your deliveries appear here afterwards.')}</Empty>;
  return (
    <ul className="dx-card divide-y divide-line px-4">
      {orders.map((order) => (
        <li key={order._id}><Link to={`/orders/${order._id}`} className="flex items-center gap-3.5 py-3.5 rounded-xl">
          <span className="dx-tile !bg-ok-bg !text-ok"><Check className="w-5 h-5" aria-hidden="true" /></span>
          <span className="flex-1 min-w-0"><span className="block font-semibold dx-break">{customerOf(order) || t('Customer')}</span><span className="block text-sm text-soft dx-break"><Line parts={[nameOf(order), order.deliveredAt && dateTime(order.deliveredAt)]} /></span></span>
          <Ltr className="font-semibold shrink-0">{rupees(order.totalPrice)}</Ltr>
          <ChevronRight className="w-5 h-5 shrink-0 text-soft rtl:rotate-180" aria-hidden="true" />
        </Link></li>
      ))}
    </ul>
  );
};

const Orders = () => {
  const { t } = useTranslation();
  const { myOrders, availableOrders, online, setOnline } = useRider();
  const [params, setParams] = useSearchParams();
  const { busy, accept } = useAccept();
  const active = myOrders.filter(isActive);
  const setTab = (tab) => setParams({ tab }, { replace: true });
  // Someone who is delivering wants the next stop first.
  const tab = params.get('tab') || (active.length ? 'active' : 'ready');
  const count = (label, n) => (n ? `${label} ${n}` : label);

  return (
    <>
      <h1 className="dx-title">{t('Deliveries')}</h1>
      <Chips label={t('Which deliveries')} value={tab} onChange={setTab} options={[['ready', count(t('Ready'), availableOrders.length)], ['active', count(t('Active'), active.length)], ['history', t('History')]]} />
      <BringBack />
      {tab === 'history' ? <Past orders={myOrders.filter((order) => order.status === 'DELIVERED')} />
        : tab === 'active' ? <Active orders={active} />
          : !online ? <Empty icon={Bike} title={t('You are offline')} action={<button type="button" onClick={() => setOnline(true)} className="dx-btn-primary mt-3">{t('Go online')}</button>}>{t('Go online to see ready orders.')}</Empty>
            : availableOrders.length === 0 ? <Empty icon={PackageOpen} title={t('No order is ready')}>{t('Nothing is waiting. A new order appears here by itself.')}</Empty>
              : <ul className="space-y-3">{availableOrders.map((order) => <ReadyCard key={order._id} order={order} busy={busy} onAccept={async (chosen) => { if (await accept(chosen)) setTab('active'); }} />)}</ul>}
    </>
  );
};

export default Orders;
