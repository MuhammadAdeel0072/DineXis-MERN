import { useEffect, useMemo, useState } from 'react';
import { fetchRoadRoute } from '../services/RoutingService';
import { RESTAURANT } from '../utils/order';

/** The road from the rider past every place in `stops`, by way of the restaurant if asked. */
export const useRoute = (stops, riderLoc, byRestaurant = false) => {
  const [found, setFound] = useState(null); // the last route that loaded
  const [failedKey, setFailedKey] = useState(null);
  const [retry, setRetry] = useState(0);
  // The route starts from where the rider was when it was last worked out. It is
  // asked for again after moving about 200 metres, not at every GPS reading.
  const [origin, setOrigin] = useState(riderLoc);
  if (riderLoc && (!origin || Math.hypot(riderLoc.lat - origin.lat, riderLoc.lng - origin.lng) > 0.002)) setOrigin(riderLoc);

  const places = [...(byRestaurant ? [RESTAURANT] : []), ...stops.map((order) => order.shippingAddress).filter((a) => a?.lat && a?.lng)];
  // Orders are reloaded often: ask again only when the places really changed.
  const key = origin && places.length ? JSON.stringify([origin, ...places].map(({ lat, lng }) => ({ lat, lng }))) : '';
  useEffect(() => {
    if (!key) return undefined;
    let current = true;
    fetchRoadRoute(JSON.parse(key)).then((road) => {
      if (!current) return;
      if (road) setFound({ ...road, key });
      setFailedKey(road ? null : key);
    });
    return () => { current = false; };
  }, [key, retry]);

  // While a new route loads the last one stays; without places there is none.
  const route = key ? found : null;
  const next = useMemo(() => (route?.legs?.[0] ? { minutes: route.legs[0].minutes, km: route.legs[0].km.toFixed(1) } : null), [route]);
  const again = () => { if (riderLoc) setOrigin(riderLoc); setRetry((n) => n + 1); };
  return { route, next, failed: Boolean(key) && failedKey === key, again };
};
