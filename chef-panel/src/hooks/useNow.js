import { useEffect, useState } from 'react';

/** The time, looked at again every few seconds. */
export const useNow = (every = 5000) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
};
