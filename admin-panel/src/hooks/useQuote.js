import { useEffect, useState } from 'react';
import api from '../services/api';
import { errorText } from '../utils/orderText';
import { toItems } from '../utils/cartLines';

/** The server's price for the chosen dishes, with deals and tax. */
export const useQuote = (cart) => {
  const [answer, setAnswer] = useState({});
  useEffect(() => {
    if (!cart.length) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      api.post('/pos/quote', { orderItems: toItems(cart) })
        .then((res) => { if (current) setAnswer({ cart, quote: res.data }); })
        .catch((err) => { if (current) setAnswer({ cart, error: errorText(err, 'The total could not be worked out. Check your connection.') }); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [cart]);
  // An answer for other dishes is not a price for these.
  return answer.cart === cart && cart.length ? { quote: answer.quote || null, quoteError: answer.error || '' } : { quote: null, quoteError: '' };
};
