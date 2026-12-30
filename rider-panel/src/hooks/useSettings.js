import { useEffect, useState } from 'react';
import api from '../services/api';

let asked; // once for the whole visit

/** The restaurant's own address and phone. Empty until they are known. */
export const useSettings = () => {
  const [settings, setSettings] = useState({});
  useEffect(() => {
    let here = true;
    asked ??= api.get('/settings').then((res) => res.data);
    asked.then((data) => { if (here) setSettings(data); }).catch(() => { asked = undefined; });
    return () => { here = false; };
  }, []);
  return settings;
};
