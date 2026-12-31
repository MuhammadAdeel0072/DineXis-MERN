import { useCallback, useEffect, useState } from 'react';
import { getMyCash } from '../services/api';
import { useRider } from './useRider';
import { useNewest } from './useNewest';

/** The delivery cash I hold. Follows my orders: they reload often, and after each delivery. */
export const useCash = () => {
  const { myOrders } = useRider();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const newest = useNewest();
  const load = useCallback(() => {
    const isNewest = newest();
    return getMyCash()
      .then((result) => { if (!isNewest()) return; setData(result); setError(null); })
      .catch((err) => { if (isNewest()) setError(err.response?.data?.message || ''); });
  }, [newest]);
  useEffect(() => { load(); }, [load, myOrders]);
  return { data, error, load };
};
