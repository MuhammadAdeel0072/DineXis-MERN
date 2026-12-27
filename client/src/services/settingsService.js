import { useEffect, useState } from 'react';
import apiClient from './apiClient';

/** Delivery fee, tax and pickup settings, decided by the restaurant. */
export const useBusinessSettings = () => {
  const [settings, setSettings] = useState(null);
  const [failed, setFailed] = useState(false);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    apiClient.get('/settings')
      .then(({ data }) => { if (current) { setSettings(data); setFailed(false); } })
      .catch((error) => {
        console.error('Failed to load settings', error);
        if (current) setFailed(true);
      });
    return () => { current = false; };
  }, [attempt]);
  return { settings, failed, reload: () => setAttempt((n) => n + 1) };
};

/** The same sum the server does. The server's total is the one charged. The tax can depend on the way to pay. */
export const orderTotals = (subtotal, settings, delivery = true, method = 'cod') => {
  if (!settings) return { tax: null, deliveryFee: null, total: null };
  const tax = Math.round(subtotal * ((settings.taxRates?.[method] ?? settings.taxRatePercent) / 100));
  const free = settings.freeDeliveryAbove > 0 && subtotal > settings.freeDeliveryAbove;
  const deliveryFee = delivery && !free ? settings.deliveryFee : 0;
  return { tax, deliveryFee, total: subtotal + tax + deliveryFee };
};
