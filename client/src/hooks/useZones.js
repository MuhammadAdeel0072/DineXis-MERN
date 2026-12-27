import { useEffect, useState } from 'react';
import apiClient from '../services/apiClient';
import { useSocket } from './useSocket';

/** Where the restaurant delivers. An empty list: one fee for everywhere. */
export const useZones = () => {
  const { siteUpdate } = useSocket();
  const [zones, setZones] = useState(null);
  const changedAt = siteUpdate?.type === 'zoneUpdate' ? siteUpdate.timestamp : null;
  useEffect(() => {
    let current = true;
    apiClient.get('/zones')
      .then(({ data }) => { if (current) setZones(data.zones); })
      .catch((error) => console.error('Delivery areas could not be loaded', error));
    return () => { current = false; };
  }, [changedAt]);
  return zones;
};

/** "Rs. 120, free above Rs. 2000, smallest order Rs. 400" */
export const zoneTerms = (zone) => [
  zone.fee === 0 ? 'Free delivery' : `Delivery Rs. ${zone.fee}`,
  zone.fee > 0 && zone.freeAbove ? `free above Rs. ${zone.freeAbove}` : '',
  zone.minOrder > 0 ? `smallest order Rs. ${zone.minOrder}` : '',
  zone.hours,
].filter(Boolean).join(', ');

export const zoneOf = (zones, area) => zones?.find((zone) => zone.areas.some((name) => name.toLowerCase() === (area || '').trim().toLowerCase()));
