import { useCallback, useEffect, useState } from 'react';
import apiClient from './apiClient';

/** Delivery fee, tax and pickup settings, decided by the restaurant. */
export const useBusinessSettings = () => {
  const [settings, setSettings] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/settings');
      setSettings(data);
      setFailed(false);
    } catch (error) {
      console.error('Failed to load settings', error);
      setFailed(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  return { settings, failed, reload: load };
};

/** The same sum the server does. The server's total is the one charged. */
export const orderTotals = (subtotal, settings, delivery = true) => {
  if (!settings) return { tax: null, deliveryFee: null, total: null };
  const tax = Math.round(subtotal * (settings.taxRatePercent / 100));
  const free = settings.freeDeliveryAbove > 0 && subtotal > settings.freeDeliveryAbove;
  const deliveryFee = delivery && !free ? settings.deliveryFee : 0;
  return { tax, deliveryFee, total: subtotal + tax + deliveryFee };
};
