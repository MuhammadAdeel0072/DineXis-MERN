import { useTranslation } from 'react-i18next';
import { useAction } from './useAction';
import { useRider } from './useRider';

/** Take a ready order. One on the way of a running delivery joins the same trip. */
export const useAccept = () => {
  const { t } = useTranslation();
  const { claim, batchToRoute } = useRider();
  const { busy, run } = useAction();
  const accept = (order) => run(order._id, () => (order.onRoute ? batchToRoute : claim)(order._id), t('The order is yours'));
  return { busy, accept };
};
