import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import SmartCartSuggestions from '../components/SmartCartSuggestions';
import { ActionBar, Empty, PageHead, Sheet, Stepper, Sum } from '../components/ui';
import { useCart } from '../hooks/useCart';
import { useZones } from '../hooks/useZones';
import { orderTotals, useBusinessSettings } from '../services/settingsService';
import { money } from '../utils/money';
import { itemText } from '../utils/orderText';

const Cart = () => {
  const { state, dispatch } = useCart();
  const { cartItems } = state;
  const [clearing, setClearing] = useState(false);
  const { settings } = useBusinessSettings();
  // With delivery areas the fee is known once the customer chooses theirs.
  const zones = useZones();
  const byArea = zones?.length > 0;
  const subtotal = cartItems.reduce((sum, item) => sum + item.qty * item.price, 0);
  const { tax, total, deliveryFee } = orderTotals(subtotal, settings, !byArea);
  const known = total !== null && zones !== null;

  const setQty = (item, qty) => {
    // Only a dish whose stock is counted can run out.
    if (item.trackStock && qty > item.qty && qty > item.countInStock) { toast.error(`Only ${item.countInStock} of ${item.name} left`); return; }
    dispatch({ type: 'ADD_TO_CART', payload: { ...item, qty } });
  };
  const remove = (item) => { dispatch({ type: 'REMOVE_FROM_CART', payload: item }); toast.success(`${item.name} removed`); };

  if (!cartItems.length) {
    return <div className="dx-narrow pb-10"><PageHead title="Your cart" back /><Empty icon={ShoppingBag} title="Your cart is empty" action={<Link to="/menu" className="dx-btn-primary">See the menu</Link>}>Choose something good and it will wait for you here.</Empty></div>;
  }
  return (
    <div className="dx-wide pb-6 lg:pb-10">
      <PageHead title="Your cart" back><button type="button" onClick={() => setClearing(true)} className="dx-link px-2">Clear</button></PageHead>
      <div className="grid md:grid-cols-[1fr_320px] lg:grid-cols-[1fr_400px] gap-x-8 lg:gap-x-12 items-start">
        <div className="min-w-0">
          <ul className="divide-y divide-line md:bg-card md:border md:border-line md:rounded-[28px] md:px-6">
            {cartItems.map((item, i) => (
              <li key={`${item.product}-${i}`} className="flex items-center gap-3 md:gap-5 py-4 first:pt-0 md:first:pt-4">
                <img src={item.image} alt="" className="dx-picture w-16 h-16 md:w-[84px] md:h-[84px]" />
                <div className="flex-1 min-w-0">
                  <h2 className="font-sans font-semibold text-base tracking-normal dx-break"><Link to={`/menu/${item.product}`} className="inline-block py-0.5 hover:underline underline-offset-4">{item.name}</Link></h2>
                  {itemText(item) && <p className="text-sm text-soft dx-break">{itemText(item)}</p>}
                  <p className="dx-price">{money(item.qty * item.price)}</p>
                </div>
                <div className="flex flex-col lg:flex-row items-end lg:items-center gap-1 lg:gap-3">
                  <Stepper qty={item.qty} name={item.name} onChange={(qty) => setQty(item, qty)} />
                  <button type="button" onClick={() => remove(item)} aria-label={`Remove ${item.name} from cart`} className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-full text-sm text-soft hover:text-danger"><Trash2 className="w-4 h-4" aria-hidden="true" />Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 md:row-start-2 md:col-span-2 lg:col-span-1"><SmartCartSuggestions /></div>
        <section aria-label="Total" className="mt-6 md:mt-0 md:row-start-1 md:col-start-2 lg:row-span-2 md:sticky md:top-6 md:bg-card md:border md:border-line md:rounded-[28px] md:shadow-float md:p-6">
          <h2 className="hidden md:block dx-h3 mb-3">Order summary</h2>
          <dl className="space-y-2.5">
            <Sum label="Food" value={subtotal} />
            <Sum label="Tax" value={known ? tax : 'Shown at checkout'} />
            <Sum label="Delivery" value={byArea ? 'Depends on your area' : !known ? 'Shown at checkout' : deliveryFee === 0 ? 'Free' : deliveryFee} />
            <Sum strong label={byArea ? 'Before delivery' : 'Total'} value={total ?? subtotal} />
          </dl>
          <ActionBar className="md:mt-5"><Link to="/checkout" className="dx-btn-primary w-full">Checkout · {money(total ?? subtotal)}</Link></ActionBar>
        </section>
      </div>
      <Sheet open={clearing} title="Clear your cart?" onClose={() => setClearing(false)}>
        <p className="dx-help mb-5">All dishes in it will be removed.</p>
        <div className="space-y-3">
          <button type="button" onClick={() => { dispatch({ type: 'CLEAR_CART' }); setClearing(false); toast.success('Cart cleared'); }} className="dx-btn-danger w-full">Clear cart</button>
          <button type="button" onClick={() => setClearing(false)} className="dx-btn-ghost w-full">Keep my dishes</button>
        </div>
      </Sheet>
    </div>
  );
};

export default Cart;
