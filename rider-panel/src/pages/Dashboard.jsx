import { Link } from 'react-router-dom';
import { Bike } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import BringBack from '../components/BringBack';
import { Ltr, StatusBadge } from '../components/parts';
import ReadyCard, { Facts } from '../components/ReadyCard';
import ThemeButton from '../components/ThemeButton';
import { Empty, Toggle } from '../components/ui';
import { useAccept } from '../hooks/useAccept';
import { useAuth } from '../hooks/useAuth';
import { useCash } from '../hooks/useCash';
import { useRider } from '../hooks/useRider';
import { addressOf, countOf, isActive, nameOf, rupees } from '../utils/order';

const Tile = ({ label, children }) => <div className="dx-card p-4 min-w-0"><p className="text-sm text-soft">{label}</p><p className="dx-num dx-break mt-1">{children}</p></div>;

const Dashboard = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { myOrders, availableOrders, stats, online, setOnline } = useRider();
  const { data: cash } = useCash();
  const { busy, accept } = useAccept();
  const next = myOrders.find(isActive);
  const items = next && countOf(next);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="dx-title dx-break min-w-0">{user?.firstName ? t('Hello, {{name}}', { name: user.firstName }) : t('Home')}</h1>
        <ThemeButton className="lg:!hidden" />
      </div>
      <section aria-label={t('Online')} className={`flex items-center justify-between gap-4 px-4 py-3 rounded-3xl transition-colors duration-200 ${online ? 'bg-ok-bg' : 'bg-tint'}`}>
        <div className="min-w-0"><p className="dx-name">{online ? t('You are online') : t('You are offline')}</p><p className="text-sm text-soft">{online ? t('Ready orders come to you') : t('Ready orders are hidden. The office can still give you one.')}</p></div>
        <Toggle label={t('Online')} showLabel={false} checked={online} onChange={setOnline} />
      </section>
      <BringBack />
      {next && (
        <section aria-labelledby="next-delivery" className="rounded-3xl bg-peach p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="next-delivery" className="dx-h3">{t('Your next delivery')}</h2><StatusBadge order={next} /></div>
          <p className="dx-name dx-break">{addressOf(next) || t('No address was given')}</p>
          <Facts order={next} before={[nameOf(next), items === 1 ? t('1 item') : t('{{n}} items', { n: items })]} />
          <Link to={`/orders/${next._id}`} className="dx-btn-primary dx-big !mt-3">{t('Open delivery')}</Link>
        </section>
      )}
      {(online || next) && (
        <div className="grid grid-cols-2 gap-3">
          <Tile label={t('Delivered today')}>{stats?.completedToday ?? 0}</Tile>
          <Tile label={t('Cash to hand in')}>{cash ? <Ltr>{rupees(cash.cashInHand)}</Ltr> : '…'}</Tile>
        </div>
      )}
      {online ? (
        <section aria-labelledby="ready-orders" className="space-y-3">
          <div className="flex items-center justify-between gap-3"><h2 id="ready-orders" className="dx-h3">{t('Ready in the kitchen')}</h2>{availableOrders.length > 0 && <Link to="/orders?tab=ready" className="dx-link">{t('See all')}</Link>}</div>
          {availableOrders.length === 0 ? <p className="text-soft">{t('Nothing is waiting. A new order appears here by itself.')}</p>
            : <ul className="space-y-3">{availableOrders.slice(0, 2).map((order) => <ReadyCard key={order._id} order={order} busy={busy} onAccept={next ? undefined : accept} />)}</ul>}
        </section>
      ) : !next && (
        <Empty icon={Bike} title={t('Ready to ride?')} action={<button type="button" onClick={() => setOnline(true)} className="dx-btn-primary dx-big mt-4">{t('Go online')}</button>}>{t('Go online to see ready orders.')}</Empty>
      )}
    </>
  );
};

export default Dashboard;
