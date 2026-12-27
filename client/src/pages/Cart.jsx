import { useState } from 'react';
import { useCart } from '../hooks/useCart';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Trash2, Plus, Minus, ArrowLeft, ShoppingBag, CheckCircle } from 'lucide-react';
import SmartCartSuggestions from '../components/SmartCartSuggestions';
import { useBusinessSettings, orderTotals } from '../services/settingsService';

const Cart = () => {
  const { state, dispatch } = useCart();
  const { cartItems } = state;
  const navigate = useNavigate();
  const [confirmingClear, setConfirmingClear] = useState(false);

  const removeFromCartHandler = (item) => {
    dispatch({ type: 'REMOVE_FROM_CART', payload: item });
    toast.success(`${item.name} removed from cart 🗑️`);
  };

  const updateQtyHandler = (item, qty) => {
    if (qty > 0 && (item.countInStock === undefined || qty <= item.countInStock)) {
      dispatch({
        type: 'ADD_TO_CART',
        payload: { ...item, qty: Number(qty) },
      });
      toast.success(`${item.name} quantity updated ✅`);
    } else if (qty > item.countInStock) {
      toast.error('Not enough stock available ❌');
    }
  };

  const subtotal = cartItems.reduce((acc, item) => acc + item.qty * item.price, 0);
  const { settings } = useBusinessSettings();
  const { tax, deliveryFee, total } = orderTotals(subtotal, settings);
  const known = total !== null;
  const estimatedPoints = Math.floor((total ?? subtotal) * 10);

  const checkoutHandler = () => {
    if (cartItems.length === 0) return;
    navigate('/checkout');
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-12 pb-32 lg:pb-12">
      <div className="flex flex-row justify-between items-start sm:items-end mb-8 sm:mb-12 gap-4">
        <div>
          <h1 className="text-4xl sm:text-5xl font-serif font-bold text-white mb-2">My Cart</h1>
          <p className="text-gold/60 font-medium tracking-widest uppercase text-xs">Order Summary</p>
        </div>
        <Link to="/menu" className="flex items-center gap-2 min-h-[44px] text-muted hover:text-gold transition-colors font-medium">
          <ArrowLeft className="w-4 h-4" /> Menu
        </Link>
      </div>

      {cartItems.length === 0 ? (
        <div className="card-premium p-6 sm:p-16 lg:p-24 text-center">
          <div className="w-24 h-24 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-10 border border-gold/20">
            <ShoppingBag className="w-12 h-12 text-gold/60" />
          </div>
          <p className="text-3xl sm:text-4xl text-white font-serif font-black mb-8 sm:mb-10">Your cart is empty</p>
          <Link to="/menu" className="inline-flex items-center justify-center gap-4 bg-gold text-charcoal px-6 sm:px-12 py-4 sm:py-5 min-h-[52px] w-full sm:w-auto rounded-[2rem] font-black hover:scale-105 active:scale-95 transition-all shadow-2xl shadow-gold/30 uppercase tracking-[0.2em] text-xs">
            Begin Dining <ArrowLeft className="w-4 h-4 rotate-180" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-16">
          {/* Cart Items */}
          <div className="lg:col-span-2 space-y-6 sm:space-y-10 min-w-0">
            {cartItems.map((item, index) => (
              <div key={`${item.product}-${index}`} className="card-premium p-5 sm:p-10 flex flex-col md:flex-row items-center gap-6 md:gap-10 group hover:border-gold/30">
                <div className="w-32 h-32 sm:w-40 sm:h-40 max-w-full flex-shrink-0 relative group-hover:scale-105 transition-transform duration-700">
                  <img src={item.image} alt={item.name} className="w-full h-full object-cover rounded-[2.5rem] shadow-2xl" />
                  <div className="absolute inset-0 rounded-[2.5rem] border-2 border-white/10 group-hover:border-gold/30 transition-colors"></div>
                </div>
                
                <div className="flex-1 w-full min-w-0">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-2">
                    <h3 className="text-2xl sm:text-3xl font-serif font-black text-white group-hover:text-gold transition-colors dx-break min-w-0">{item.name}</h3>
                    <div className="text-2xl sm:text-3xl font-black text-gold shrink-0">Rs. {(item.qty * item.price).toFixed(0)}</div>
                  </div>
                  {(item.variantName || item.selectedVariant?.name) && (
                    <div className="mb-4">
                      <span className="bg-gold/10 border border-gold/20 text-gold text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg">
                        Size: {item.variantName || item.selectedVariant.name}
                      </span>
                    </div>
                  )}
                  {item.selectedOptions && item.selectedOptions.length > 0 && (
                    <div className="mb-4 flex flex-wrap gap-2">
                      {item.selectedOptions.map((opt, i) => (
                        <span key={i} className="bg-gold/10 border border-gold/20 text-gold text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg">
                          {opt.groupName}: {opt.optionName} {opt.price > 0 ? `(+Rs. ${opt.price})` : ''}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-muted text-sm mb-8 line-clamp-2 font-medium">"{item.description}"</p>
                  
                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 sm:gap-8">
                    <div className="flex items-center gap-2 sm:gap-5 bg-white/[0.03] p-2 rounded-[1.5rem] border border-white/10 shadow-inner">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.name}`}
                        disabled={item.qty <= 1}
                        onClick={() => updateQtyHandler(item, item.qty - 1)}
                        className="p-3 dx-touch flex items-center justify-center bg-white/5 hover:bg-gold hover:text-charcoal rounded-xl transition-all active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Minus className="w-5 h-5" aria-hidden="true" />
                      </button>
                      <span aria-live="polite" aria-label={`Quantity ${item.qty}`} className="w-10 text-center font-black text-2xl text-white">{item.qty}</span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.name}`}
                        onClick={() => updateQtyHandler(item, item.qty + 1)}
                        className="p-3 dx-touch flex items-center justify-center bg-white/5 hover:bg-gold hover:text-charcoal rounded-xl transition-all active:scale-90"
                      >
                        <Plus className="w-5 h-5" aria-hidden="true" />
                      </button>
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove ${item.name} from cart`}
                      onClick={() => removeFromCartHandler(item)}
                      className="text-muted hover:text-error p-3 min-h-[44px] transition-all flex items-center gap-2 text-[10px] font-black uppercase tracking-widest border border-transparent hover:border-red-500/20 rounded-2xl"
                    >
                      <Trash2 className="w-5 h-5" /> Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* Smart Recommendations */}
            <SmartCartSuggestions />
          </div>

          {/* Summary */}
          <div className="lg:col-span-1">
            <div className="card-premium p-6 sm:p-12 lg:sticky lg:top-28 shadow-2xl bg-[#1a1a1a]/40 group hover:border-gold/30">
              <h2 className="text-2xl sm:text-3xl font-serif font-black mb-8 sm:mb-10 text-white border-b border-white/5 pb-6 sm:pb-8">Order Summary</h2>
              
              <div className="space-y-6 mb-12">
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-muted text-sm font-black uppercase tracking-wide sm:tracking-widest">
                  <span>Subtotal ({cartItems.reduce((acc, item) => acc + item.qty, 0)} Items)</span>
                  <span className="text-white">Rs. {subtotal.toFixed(0)}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-muted text-sm font-black uppercase tracking-wide sm:tracking-widest">
                  <span>Tax</span>
                  <span className="text-white">{known ? `Rs. ${tax}` : 'Shown at checkout'}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-muted text-sm font-black uppercase tracking-wide sm:tracking-widest">
                  <span>Delivery</span>
                  {deliveryFee === 0 ? (
                    <span className="text-success font-black tracking-[0.2em] bg-success/10 px-3 py-1.5 rounded-full text-[10px]">FREE</span>
                  ) : (
                    <span className="text-white">{known ? `Rs. ${deliveryFee}` : 'Shown at checkout'}</span>
                  )}
                </div>
                
                <div className="pt-8 border-t border-white/5 flex flex-col gap-4">
                   <div className="flex flex-wrap justify-between items-center gap-x-4 w-full text-3xl sm:text-4xl font-serif font-black text-white">
                    <span>Total</span>
                    <span className="text-gold">Rs. {(total ?? subtotal).toFixed(0)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-gold/60 bg-gold/5 w-fit px-4 py-2 rounded-full mt-3 border border-gold/10">
                    <CheckCircle className="w-4 h-4 text-gold" /> Earning {estimatedPoints} Reward Points
                  </div>
                </div>
              </div>

              <button 
                onClick={checkoutHandler}
                className="w-full bg-gold text-charcoal font-black py-5 sm:py-6 min-h-[56px] rounded-[2rem] sm:rounded-[2.5rem] flex justify-center items-center gap-3 sm:gap-4 text-center transition-all transform hover:scale-[1.02] hover:shadow-[0_30px_60px_rgba(212,175,55,0.3)] active:scale-95 group shadow-2xl uppercase tracking-[0.2em] text-xs"
              >
                Proceed to Checkout
                <ArrowLeft className="w-5 h-5 rotate-180 group-hover:translate-x-2 transition-transform duration-300" />
              </button>
              
              {confirmingClear ? (
                <div role="alert" className="mt-6 p-4 rounded-2xl border border-error/30 bg-error/10 text-center">
                  <p className="text-sm text-white font-bold mb-4">Remove all items from your cart?</p>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <button type="button" onClick={() => setConfirmingClear(false)} className="dx-btn-ghost flex-1">Keep items</button>
                    <button
                      type="button"
                      onClick={() => { dispatch({ type: 'CLEAR_CART' }); setConfirmingClear(false); toast.success('Cart cleared'); }}
                      className="dx-btn flex-1 bg-crimson text-white hover:opacity-90"
                    >
                      Clear cart
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmingClear(true)} className="dx-btn-ghost w-full mt-6">
                  Clear cart
                </button>
              )}
              <p className="text-center text-[10px] text-muted mt-8 uppercase tracking-[0.3em] font-black">Encrypted Secure Transaction</p>
            </div>
          </div>
        </div>
      )}
      {cartItems.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden bg-charcoal/95 backdrop-blur-md border-t border-gold/20 px-4 pt-3 dx-safe-bottom">
          <div className="flex items-center gap-4 max-w-xl mx-auto">
            <div className="min-w-0">
              <p className="text-[11px] font-black uppercase tracking-widest text-muted">Total</p>
              <p className="text-xl font-black text-gold leading-tight">Rs. {(total ?? subtotal).toFixed(0)}</p>
            </div>
            <button type="button" onClick={checkoutHandler} className="dx-btn-primary flex-1 min-h-[52px] uppercase tracking-widest">
              Checkout
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Cart;
