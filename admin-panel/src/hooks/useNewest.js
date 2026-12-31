import { useCallback, useRef } from 'react';

/**
 * A slow old answer must not replace a newer one. Call it when asking; what it
 * returns says whether that question is still the last one asked.
 */
export const useNewest = () => {
  const last = useRef(0);
  return useCallback(() => {
    const mine = ++last.current;
    return () => mine === last.current;
  }, []);
};
