import { useCallback, useEffect, useRef, useState } from 'react';
import { quoteOrder } from '../services/orderService';

/**
 * What the restaurant will charge for this basket. Asked again whenever
 * something that changes the price changes; `quote` is null until it is known.
 */
export const useQuote = ({ cartItems, orderType, area, branchId, paymentMethod, rewardId }) => {
  const [answer, setAnswer] = useState({ key: '' });
  const [attempt, setAttempt] = useState(0);
  const body = JSON.stringify({
    orderItems: cartItems.map(({ product, qty, variantName, selectedVariant, selectedOptions }) => ({ product, qty, variantName: variantName || selectedVariant?.name, selectedOptions: selectedOptions || [] })),
    orderType, area, branchId, paymentMethod, rewardId: rewardId || undefined,
  });
  const asked = useRef(false);
  const empty = cartItems.length === 0;
  const key = `${attempt} ${body}`;
  useEffect(() => {
    if (empty) return undefined;
    let current = true;
    // Only changes wait, for the next key; the first question goes at once.
    const pause = asked.current ? 200 : 0;
    const timer = setTimeout(() => {
      asked.current = true;
      quoteOrder(JSON.parse(body))
        .then((quote) => { if (current) setAnswer({ key, quote }); })
        .catch((error) => { if (current) setAnswer({ key, error: error.response?.data?.message || 'The total could not be loaded. Check your connection.' }); });
    }, pause);
    return () => { current = false; clearTimeout(timer); };
  }, [key, body, empty]);
  const known = answer.key === key ? answer : {};
  return { quote: known.quote || null, error: known.error || '', reload: useCallback(() => setAttempt((n) => n + 1), []) };
};
