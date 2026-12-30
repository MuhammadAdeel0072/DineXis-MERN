import { Navigation, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BackHeader, Bottom, Line } from '../components/parts';
import RouteMap from '../components/RouteMap';
import { useRider } from '../hooks/useRider';
import { useRoute } from '../hooks/useRoute';
import { useSettings } from '../hooks/useSettings';
import { addressOf, directionsTo, directionsToAll, directionsToRestaurant, isActive } from '../utils/order';

/** Every stop of this trip on one map. */
const RoutePage = () => {
  const { t } = useTranslation();
  const { myOrders, location } = useRider();
  const { businessAddress } = useSettings();
  const stops = myOrders.filter(isActive);
  const toKitchen = stops.some((order) => ['ASSIGNED', 'ACCEPTED'].includes(order.status));
  const { route, next, failed, again } = useRoute(stops, location, toKitchen);
  const link = toKitchen ? directionsToRestaurant(businessAddress) : stops[0] && directionsTo(stops[0]);
  const all = directionsToAll(stops, location);

  return (
    <>
      <BackHeader to="/orders?tab=active" label={t('Back to deliveries')} title={t('Your route')} />
      <RouteMap stops={stops} restaurant={toKitchen || !stops.length} riderLoc={location} route={route} className="h-[38dvh] min-h-56" />
      <Bottom>
        {stops.length === 0 ? <p className="text-soft py-2">{t('No delivery under way')}</p> : (
          <>
            <p className="dx-num">{next ? t('Next stop: {{n}} min', { n: next.minutes }) : t('Next stop')}</p>
            <p className="text-soft dx-break"><Line parts={[toKitchen ? businessAddress || t('The restaurant') : addressOf(stops[0]), next && t('{{n}} km', { n: next.km })]} /></p>
            {link && <a href={link} target="_blank" rel="noopener noreferrer" className="dx-btn-primary dx-big mt-1"><Navigation className="w-5 h-5" aria-hidden="true" />{t('Open directions')}</a>}
            {all && <a href={all} target="_blank" rel="noopener noreferrer" className="dx-btn-ghost dx-big">{t('Directions for all {{n}} stops', { n: stops.length })}</a>}
            <button type="button" onClick={again} className="dx-link"><RotateCcw className="w-4 h-4" aria-hidden="true" />{t('Work out the route again')}</button>
            <p className="text-sm text-soft" role="status">{failed ? t('The road could not be worked out. Open directions still works.') : t('No map? The addresses are under Active.')}</p>
          </>
        )}
      </Bottom>
    </>
  );
};

export default RoutePage;
