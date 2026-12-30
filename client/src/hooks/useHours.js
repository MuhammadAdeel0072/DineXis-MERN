import { useEffect, useState } from 'react';
import apiClient from '../services/apiClient';

/** When the restaurant is open today: { isOpen, openTime, closeTime }. */
export const useHours = () => {
  const [days, setDays] = useState([]);
  useEffect(() => {
    let current = true;
    apiClient.get('/schedule').then(({ data }) => { if (current && Array.isArray(data)) setDays(data); }).catch((error) => console.error('Opening hours could not be loaded', error));
    return () => { current = false; };
  }, []);
  const name = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  return { days, today: days.find((d) => d.day === name) };
};
