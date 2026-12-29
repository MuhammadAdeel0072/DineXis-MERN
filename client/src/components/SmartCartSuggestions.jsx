import { useCallback, useEffect, useState } from 'react';
import { useCart } from '../hooks/useCart';
import apiClient from '../services/apiClient';
import { Dishes } from './Dish';
import { Notice } from './ui';

/** "Complete your meal": what goes well with what is in the cart. */
const SmartCartSuggestions = () => {
  const { state } = useCart();
  const [dishes, setDishes] = useState([]);
  const [failed, setFailed] = useState(false);
  const inCart = state.cartItems.map((item) => item.product).filter(Boolean).join(',');
  const load = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/recommendations', { params: { cartItems: inCart } });
      setDishes(Array.isArray(data) ? data : []);
      setFailed(false);
    } catch (error) { console.error('Suggestions could not be loaded', error); setFailed(true); }
  }, [inCart]);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);
  if (failed) return <Notice kind="error" className="mt-6" title="Suggestions could not be loaded" action={<button type="button" onClick={load} className="dx-btn-ghost dx-small">Try again</button>}>Your cart is unchanged.</Notice>;
  if (!dishes.length) return null;
  return (
    <section aria-labelledby="cart-suggestions" className="mt-6 md:mt-10">
      <h2 id="cart-suggestions" className="font-sans font-bold text-lg tracking-normal mb-3">Complete your meal</h2>
      <Dishes products={dishes.slice(0, 3)} className="md:grid-cols-3" />
    </section>
  );
};

export default SmartCartSuggestions;
