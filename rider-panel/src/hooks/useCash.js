import { useCallback, useEffect, useState } from 'react';
import { getMyCash } from '../services/api';
import { useRider } from './useRider';

/** The delivery cash I hold. Follows my orders: they reload often, and after each delivery. */
export const useCash = () => {
  const { myOrders } = useRider();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => getMyCash()
    .then((result) => { setData(result); setError(null); })
    .catch((err) => setError(err.response?.data?.message || '')), []);
  useEffect(() => { load(); }, [load, myOrders]);
  return { data, error, load };
};
