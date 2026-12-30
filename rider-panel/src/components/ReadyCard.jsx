import { useTranslation } from 'react-i18next';
import { Line, Ltr } from './parts';
import { Link } from 'react-router-dom';
import { areaOf, kmOf, nameOf, payText } from '../utils/order';

/** Distance and payment on one line. */
export const Facts = ({ order, before = [] }) => {
  const { t } = useTranslation();
  const km = kmOf(order);
  return <p className="text-sm text-soft dx-break"><Line parts={[...before, km !== null && t('{{n}} km', { n: km.toFixed(1) }), payText(order, t)]} /></p>;
};

/** An order that waits in the kitchen for a rider. */
const ReadyCard = ({ order, busy, onAccept }) => {
  const { t } = useTranslation();
  return (
    <li className="dx-card p-4">
      <Link to={`/orders/${order._id}`} className="block space-y-1.5 rounded-xl">
        <span className="flex items-center justify-between gap-3"><Ltr className="font-bold">{nameOf(order)}</Ltr><span className={`dx-badge ${order.onRoute ? 'dx-badge-info' : 'dx-badge-success'}`}>{order.onRoute ? t('On your way') : t('Ready')}</span></span>
        <h3 className="dx-name dx-break">{areaOf(order) || t('No area was given')}</h3>
        <Facts order={order} />
      </Link>
      {onAccept && <button type="button" onClick={() => onAccept(order)} disabled={Boolean(busy)} aria-busy={busy === order._id} aria-label={`${t('Accept order')} ${nameOf(order)}`} className="dx-btn-primary dx-big mt-3">{busy === order._id ? t('Saving…') : t('Accept order')}</button>}
    </li>
  );
};

export default ReadyCard;
