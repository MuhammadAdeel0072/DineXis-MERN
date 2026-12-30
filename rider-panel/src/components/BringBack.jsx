import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Notice } from './ui';
import { useRider } from '../hooks/useRider';
import { nameOf } from '../utils/order';

/** Orders that were not delivered go back to the restaurant. */
const BringBack = () => {
  const { t } = useTranslation();
  return useRider().myOrders.filter((order) => order.status === 'DELIVERY_FAILED').map((order) => (
    <Notice key={order._id} kind="warning" title={t('Bring {{order}} back to the restaurant', { order: nameOf(order) })} action={<Link to={`/orders/${order._id}`} className="dx-btn-ghost dx-small">{t('Open')}</Link>}>{t('A manager decides what happens next.')}</Notice>
  ));
};

export default BringBack;
