import React, { useState } from 'react';
import { useCart } from '../context/CartContext';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Trash2, Plus, Minus, ArrowLeft, ShoppingBag, CheckCircle } from 'lucide-react';
import SmartCartSuggestions from '../components/SmartCartSuggestions';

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
  const tax = 0;
  const deliveryFee = subtotal > 50 ? 0 : 5;
  const total = subtotal + tax + deliveryFee;
  const estimatedPoints = Math.floor(total * 10);

  const checkoutHandler = () => {
    if (cartItems.length === 0) return;
    navigate('/checkout');
  };

  return (
    <div className="container mx-auto px-6 py-12">
      <div className="flex flex-col lg:flex-row justify-between items-end mb-12 gap-6">
        <div>
          <h1 className="text-5xl font-serif font-bold text-white mb-2">My Cart</h1>
          <p className="text-gold/60 font-medium tracking-widest uppercase text-xs">Order Summary</p>
        </div>
        <Link to="/menu" className="flex items-center gap-2 min-h-[44px] text-muted hover:text-gold transition-colors font-medium">
          <ArrowLeft className="w-4 h-4" /> Menu
        </Link>
      </div>

      {cartItems.length === 0 ? (
        <div className="card-premium p-24 text-center">
          <div className="w-24 h-24 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-10 border border-gold/20">
            <ShoppingBag className="w-12 h-12 text-gold/60" />
          </div>
          <p className="text-4xl text-white font-serif font-black mb-10">Your cart is empty</p>
          <Link to="/menu" className="inline-flex items-center gap-4 bg-gold text-charcoal px-12 py-5 rounded-[2rem] font-black hover:scale-105 active:scale-95 transition-all shadow-2xl shadow-gold/30 uppercase tracking-[0.2em] text-xs">
            Begin Dining <ArrowLeft className="w-4 h-4 rotate-180" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
          {/* Cart Items */}
          <div className="lg:col-span-2 space-y-10">
            {cartItems.map((item, index) => (
              <div key={`${item.product}-${index}`} className="card-premium p-10 flex flex-col md:flex-row items-center gap-10 group hover:border-gold/30">
                <div className="w-40 h-40 flex-shrink-0 relative group-hover:scale-105 transition-transform duration-700">
                  <img src={item.image} alt={item.name} className="w-full h-full object-cover rounded-[2.5rem] shadow-2xl" />
                  <div className="absolute inset-0 rounded-[2.5rem] border-2 border-white/10 group-hover:border-gold/30 transition-colors"></div>
                </div>
                
                <div className="flex-1 w-full">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-2">
                    <h3 className="text-3xl font-serif font-black text-white group-hover:text-gold transition-colors">{item.name}</h3>
                    <div className="text-3xl font-black text-gold">Rs. {(item.qty * item.price).toFixed(0)}</div>
                  </div>
                  {item.selectedVariant && (
                    <div className="mb-4">
                      <span className="bg-gold/10 border border-gold/20 text-gold text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg">
                        Size: {item.selectedVariant.name}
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
                  
                  <div className="flex items-center justify-center md:justify-start gap-8">
                    <div className="flex items-center gap-5 bg-white/[0.03] p-2 rounded-[1.5rem] border border-white/10 shadow-inner">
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
            <div className="card-premium p-12 sticky top-28 shadow-2xl bg-[#1a1a1a]/40 group hover:border-gold/30">
              <h2 className="text-3xl font-serif font-black mb-10 text-white border-b border-white/5 pb-8">Order Summary</h2>
              
              <div className="space-y-6 mb-12">
                <div className="flex justify-between text-muted text-sm font-black uppercase tracking-widest">
                  <span>Subtotal ({cartItems.reduce((acc, item) => acc + item.qty, 0)} Items)</span>
                  <span className="text-white">Rs. {subtotal.toFixed(0)}</span>
                </div>
                <div className="flex justify-between text-muted text-sm font-black uppercase tracking-widest">
                  <span>Service Tax</span>
                  <span className="text-green-500">Free</span>
                </div>
                <div className="flex justify-between text-muted text-sm font-black uppercase tracking-widest">
                  <span>Logistics</span>
                  {deliveryFee === 0 ? (
                    <span className="text-green-500 font-black tracking-[0.2em] bg-green-500/10 px-3 py-1.5 rounded-full text-[9px]">COMPLIMENTARY</span>
                  ) : (
                    <span className="text-white">Rs. {deliveryFee.toFixed(0)}</span>
                  )}
                </div>
                
                <div className="pt-8 border-t border-white/5 flex flex-col gap-4">
                   <div className="flex justify-between items-center w-full text-4xl font-serif font-black text-white">
                    <span>Total</span>
                    <span className="text-gold">Rs. {total.toFixed(0)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[9px] font-black uppercase tracking-[0.2em] text-gold/60 bg-gold/5 w-fit px-4 py-2 rounded-full mt-3 border border-gold/10">
                    <CheckCircle className="w-4 h-4 text-gold" /> Earning {estimatedPoints} Reward Points
                  </div>
                </div>
              </div>

              <button 
                onClick={checkoutHandler}
                className="w-full bg-gold text-charcoal text-lg font-black py-6 rounded-[2.5rem] flex justify-center items-center gap-4 transition-all transform hover:scale-[1.02] hover:shadow-[0_30px_60px_rgba(212,175,55,0.3)] active:scale-95 group shadow-2xl uppercase tracking-[0.2em] text-xs"
              >
                Proceed to Checkout
                <ArrowLeft className="w-5 h-5 rotate-180 group-hover:translate-x-2 transition-transform duration-300" />
              </button>
              
              {confirmingClear ? (
                <div role="alert" className="mt-6 p-4 rounded-2xl border border-error/30 bg-error/10 text-center">
                  <p className="text-sm text-white font-bold mb-4">Remove all items from your cart?</p>
                  <div className="flex gap-3">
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
              <p className="text-center text-[9px] text-muted mt-8 uppercase tracking-[0.3em] font-black">Encrypted Secure Transaction</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Cart;
