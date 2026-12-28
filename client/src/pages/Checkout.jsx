import React, { useState, useEffect } from 'react';
import { useCart } from '../hooks/useCart';
import { useAuth } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { createOrder } from '../services/orderService';
import { getPaymentConfig, startOnlinePayment } from '../services/paymentService';
import { getLoyalty } from '../services/loyaltyService';
import RewardPicker from '../components/RewardPicker';
import { useBranches, useBusinessSettings } from '../services/settingsService';
import { addAddress } from '../services/userService';
import { useZones, zoneOf } from '../hooks/useZones';
import { useQuote } from '../hooks/useQuote';
import { checkoutId, checkoutDone } from '../utils/checkoutTry';
import AddressPicker from '../components/AddressPicker';
import { addressText } from '../utils/addressText';
import { Truck, CreditCard, CheckCircle, ChevronRight, ChevronLeft, MapPin, Loader2, Smartphone, Landmark, Store } from 'lucide-react';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';

const Checkout = () => {
  const { state, dispatch } = useCart();
  const { cartItems } = state;
  const { user: profile, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  // What the customer typed; the saved profile fills only what they did not.
  // It loads in the background and must never replace typed text.
  const [typedAddress, setShippingAddress] = useState({});
  const saved = profile?.addresses?.filter((a) => a._id) || [];
  const chosenId = typedAddress.savedId || saved.find((a) => a.isDefault)?._id || 'new';
  const chosen = saved.find((a) => a._id === chosenId);
  const shippingAddress = {
    phoneNumber: profile?.phone || profile?.phoneNumber || '',
    address: '', keep: false, ...typedAddress,
    savedId: chosen ? chosen._id : 'new',
    savedArea: chosen?.area,
    area: typedAddress.area ?? chosen?.area ?? '',
    ...(chosen && { address: chosen.street }),
  };
  const changeAddress = (changes) => {
    // The area belongs to the address: choosing another address forgets it.
    setShippingAddress({ ...typedAddress, ...changes, ...('savedId' in changes && { area: undefined }) });
    setDeliveryError('');
  };

  const [orderType, setOrderType] = useState('delivery');
  const [orderNote, setOrderNote] = useState('');
  const [itemNotes, setItemNotes] = useState({});
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [loyalty, setLoyalty] = useState(null);
  const [rewardId, setRewardId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentRef, setPaymentRef] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [deliveryError, setDeliveryError] = useState('');

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const data = await getPaymentConfig();
        setPaymentConfig(data);
      } catch (error) {
        console.error('Failed to load payment config', error);
      }
    };
    fetchConfig();
    getLoyalty().then(setLoyalty).catch(() => {}); // without it there is only no reward to choose
  }, []);

  const subtotal = cartItems.reduce((acc, item) => acc + item.qty * item.price, 0);
  const { settings } = useBusinessSettings();
  const zones = useZones();
  const isPickup = orderType === 'pickup';
  const branches = useBranches();
  const [branchId, setBranchId] = useState('');
  const pickupBranch = branches.find((b) => b._id === branchId);
  const collectAt = pickupBranch ? `Collect at ${pickupBranch.name}` : 'Collect at the restaurant';

  const methods = [
    { id: 'cod', icon: Truck, label: isPickup ? 'Cash at counter' : 'Cash on delivery', account: true },
    { id: 'Online', icon: CreditCard, label: 'Card or bank app', account: paymentConfig?.online },
    { id: 'EasyPaisa', icon: Smartphone, label: 'EasyPaisa', account: paymentConfig?.easypaisaNumber },
    { id: 'JazzCash', icon: Smartphone, label: 'JazzCash', account: paymentConfig?.jazzcashNumber },
    { id: 'Bank', icon: Landmark, label: 'Bank transfer', account: paymentConfig?.bankAccount && `${paymentConfig.bankName || 'Bank'} - ${paymentConfig.bankAccount}` },
  ].filter((m) => m.account); // only accounts the restaurant has set up
  const method = methods.find((m) => m.id === paymentMethod) || methods[0];
  const isOnline = method.id === 'Online';
  const isTransfer = method.id !== 'cod' && !isOnline;
  const { quote, error: quoteError, reload: reloadQuote } = useQuote({ cartItems, orderType, area: isPickup ? undefined : shippingAddress.area, branchId: isPickup && branchId ? branchId : undefined, paymentMethod: method.id, rewardId });
  const total = quote?.totalPrice ?? null;
  const pricesChanged = quote && quote.itemsPrice !== subtotal;
  const problem = quoteError || quote?.problem;
  const accountTitle = method.id === 'Bank' ? paymentConfig?.accountTitle : '';
  const canReview = !isTransfer || paymentRef.trim().length >= 4;

  useEffect(() => {
    if (cartItems.length === 0 && !isSuccess) {
      navigate('/cart');
    }
  }, [cartItems, navigate, isSuccess]);

  const nextStep = () => setStep(s => s + 1);
  const prevStep = () => setStep(s => s - 1);

  const submitHandler = async () => {
    if (isSubmitting) return;
    if (!shippingAddress.phoneNumber || (!isPickup && !shippingAddress.address)) {
      return toast.error(isPickup ? 'A phone number is required' : 'Phone and Address are required');
    }

    setIsSubmitting(true);
    const loadingToast = toast.loading('Placing order...');
    try {
      const orderData = {
        orderItems: cartItems
          .map((item, index) => ({ ...item, notes: itemNotes[index] }))
          .filter(item => item.product) // Data Clean: Prevent errors by removing null IDs
          .map(item => ({
            product: item.product,
            name: item.name,
            qty: item.qty,
            image: item.image,
            price: item.price,
            variantName: item.variantName || item.selectedVariant?.name,
            selectedVariant: item.selectedVariant,
            selectedOptions: item.selectedOptions || [],
            notes: item.notes || ''
          })),
        shippingAddress: {
          phoneNumber: shippingAddress.phoneNumber,
          ...(!isPickup && { address: shippingAddress.address, area: shippingAddress.area, city: chosen?.city, landmark: chosen?.landmark }),
        },
        orderType,
        branchId: isPickup && branchId ? branchId : undefined,
        specialInstructions: orderNote,
        paymentMethod: method.id,
        paymentReference: isTransfer ? paymentRef.trim() : '',
        rewardId: rewardId || undefined,
        requestId: checkoutId(JSON.stringify([profile?._id, orderType, branchId, cartItems.map((item) => [item.product, item.qty, item.variantName, item.selectedOptions])])),
        expectedTotal: total,
      };

      const order = await createOrder(orderData);
      setIsSuccess(true);
      checkoutDone();
      if (!isPickup && !chosen && shippingAddress.keep) {
        // The order is placed. An address that could not be saved must not look like a failed order.
        addAddress({ street: shippingAddress.address, area: shippingAddress.area }).then(refreshProfile).catch(() => toast.error('Your address could not be saved to your profile'));
      }
      toast.dismiss(loadingToast);
      dispatch({ type: 'CLEAR_CART' });
      if (isOnline) {
        // The order waits. If the page cannot be opened, they can try again from there.
        const { url } = await startOnlinePayment(order._id).catch(() => ({}));
        if (url) { window.location.assign(url); return; }
        navigate(`/order-success?id=${order._id}&cancelled=1`);
        return;
      }
      navigate(`/order-success?id=${order._id}`);
    } catch (error) {
      toast.dismiss(loadingToast);
      const errorMsg = error.response?.data?.message || error.message || 'Order placement failed ❌';
      toast.error(errorMsg);
      if (error.response) reloadQuote(); // show what it costs now
      console.error('Order submission failure:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const steps = [
    { id: 1, title: isPickup ? 'Pickup' : 'Delivery', icon: isPickup ? Store : MapPin },
    { id: 2, title: 'Payment Method', icon: CreditCard },
    { id: 3, title: 'Review Order', icon: CheckCircle },
  ];

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-12 max-w-5xl">
      {/* Progress Stepper */}
      <ol aria-label="Checkout progress" className="flex justify-between items-start mb-10 sm:mb-16 max-w-2xl mx-auto relative">
        <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-white/5 -translate-y-1/2 -z-10"></div>
        <div
          className="absolute top-1/2 left-0 h-0.5 bg-gold transition-all duration-500 -translate-y-1/2 -z-10"
          style={{ width: `${((step - 1) / (steps.length - 1)) * 100}%` }}
        ></div>

        {steps.map((s) => (
          <li key={s.id} aria-current={step === s.id ? 'step' : undefined} className="flex flex-1 min-w-0 flex-col items-center gap-2 px-1">
            <div className={`w-11 h-11 sm:w-12 sm:h-12 shrink-0 rounded-full flex items-center justify-center transition-all duration-500 border-2 ${step >= s.id ? 'bg-gold border-gold text-charcoal' : 'bg-charcoal border-white/10 text-muted'
              }`}>
              <s.icon className="w-5 h-5" />
            </div>
            <span className={`text-[11px] font-black uppercase tracking-normal text-center leading-tight ${step >= s.id ? 'text-gold' : 'text-muted'}`}>
              {s.title}
            </span>
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 lg:gap-16">
        <div className="lg:col-span-3 min-w-0">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-8"
              >
                <div className="card-premium p-5 sm:p-10 shadow-2xl group hover:border-gold/20 transition-all">
                  <h2 className="text-2xl sm:text-3xl font-serif font-black text-white mb-8 sm:mb-10 border-b border-white/5 pb-6">{isPickup ? 'Pickup Details' : 'Delivery Details'}</h2>
                  <div className="space-y-8">
                    {settings?.pickupEnabled && (
                      <div role="group" aria-label="How would you like your order?" className="grid grid-cols-2 gap-3 sm:gap-4">
                        {[
                          { id: 'delivery', label: 'Delivery', icon: Truck },
                          { id: 'pickup', label: 'Pickup', icon: Store },
                        ].map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            aria-pressed={orderType === t.id}
                            onClick={() => { setOrderType(t.id); setDeliveryError(''); }}
                            className={`min-h-[56px] p-4 rounded-2xl border-2 flex items-center justify-center gap-3 font-black text-sm transition-all ${orderType === t.id ? 'border-gold bg-gold/10 text-white' : 'border-white/5 text-muted hover:border-white/20'}`}
                          >
                            <t.icon className={`w-5 h-5 ${orderType === t.id ? 'text-gold' : ''}`} aria-hidden="true" /> {t.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="space-y-3">
                      <label htmlFor="checkout-phone" className="dx-label">Phone Number</label>
                      <input
                        id="checkout-phone"
                        type="tel"
                        autoComplete="tel"
                        aria-describedby="checkout-phone-hint"
                        aria-invalid={!!deliveryError}
                        className="dx-input p-4 sm:p-5 font-bold shadow-inner"
                        placeholder="03XXXXXXXXX"
                        value={shippingAddress.phoneNumber}
                        onChange={(e) => changeAddress({ phoneNumber: e.target.value })}
                      />
                      <p id="checkout-phone-hint" className="text-xs text-muted ml-1">11-digit mobile number, e.g. 03001234567. We call this number {isPickup ? 'when your food is ready' : 'for delivery'}.</p>
                    </div>

                    {isPickup && branches.length > 0 && (
                      <div className="space-y-3">
                        <label htmlFor="checkout-branch" className="dx-label">Where will you collect it?</label>
                        <select id="checkout-branch" value={branchId} aria-invalid={!!deliveryError && !branchId} onChange={(e) => { setBranchId(e.target.value); setDeliveryError(''); }} className="dx-input">
                          <option value="">Choose a branch</option>
                          {branches.map((b) => <option key={b._id} value={b._id}>{b.name}{b.address && `, ${b.address}`}{b.isPaused && ' (no online orders now)'}</option>)}
                        </select>
                      </div>
                    )}

                    {!isPickup && <AddressPicker saved={saved} zones={zones} value={shippingAddress} invalid={!!deliveryError} onChange={changeAddress} />}

                    <div className="space-y-3">
                      <label htmlFor="checkout-note" className="dx-label">Note for the restaurant (optional)</label>
                      <textarea
                        id="checkout-note"
                        rows={2}
                        maxLength={500}
                        aria-describedby="checkout-note-hint"
                        className="dx-input p-4 sm:p-5 shadow-inner"
                        placeholder="e.g. nut allergy, ring the bell twice"
                        value={orderNote}
                        onChange={(e) => setOrderNote(e.target.value)}
                      />
                      <p id="checkout-note-hint" className="text-xs text-muted ml-1">Tell us about any allergy here. You can add a note to a single dish on the review step.</p>
                    </div>
                    {deliveryError && <p role="alert" className="dx-alert-error">{deliveryError}</p>}
                  </div>
                  <button
                    onClick={() => {
                      const { phoneNumber, address } = shippingAddress;
                      if (!phoneNumber || (!isPickup && !address)) {
                        setDeliveryError(isPickup ? 'A phone number is required.' : 'Phone number and address are both required.');
                        return;
                      }

                      if (!isPickup && zones?.length && !zoneOf(zones, shippingAddress.area)) { setDeliveryError('Choose your delivery area.'); return; }
                      if (!isPickup && problem) { setDeliveryError(problem); return; }

                      // Enhanced Phone Validation (Pakistan Standard: 03XXXXXXXXX)
                      const phoneRegex = /^03\d{9}$/;
                      if (!phoneRegex.test(phoneNumber.replace(/\s/g, ''))) {
                        setDeliveryError('Please enter a valid 11-digit phone number (e.g., 03001234567).');
                        return;
                      }

                      if (isPickup && branches.length > 0 && !branchId) {
                        setDeliveryError('Please choose where you will collect your order.');
                        return;
                      }

                      setDeliveryError('');
                      nextStep();
                    }}
                    className="mt-10 sm:mt-12 w-full min-h-[56px] bg-gold text-charcoal font-black py-5 rounded-[2rem] flex items-center justify-center gap-3 uppercase tracking-[0.2em] text-xs shadow-2xl shadow-gold/20 hover:opacity-90 active:scale-95 transition-all"
                  >
                    Continue to Payment <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-8"
              >
                <div className="card-premium p-5 sm:p-10 shadow-2xl group hover:border-gold/20 transition-all">
                  <h2 className="text-2xl sm:text-3xl font-serif font-black text-white mb-8 sm:mb-10 border-b border-white/5 pb-6">Payment Mode</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                    {methods.map((m) => (
                      <button
                        type="button"
                        key={m.id}
                        aria-pressed={method.id === m.id}
                        onClick={() => setPaymentMethod(m.id)}
                        className={`p-4 sm:p-6 min-h-[96px] rounded-[1.5rem] sm:rounded-[2rem] border-2 transition-all cursor-pointer flex flex-col items-center justify-center gap-3 ${method.id === m.id ? 'border-gold bg-gold/10 shadow-[0_0_20px_rgba(212,175,55,0.2)]' : 'border-white/5 bg-white/[0.01] hover:border-white/20'}`}
                      >
                        <m.icon className={`w-8 h-8 ${method.id === m.id ? 'text-gold' : 'text-muted'}`} aria-hidden="true" />
                        <span className={`font-black text-[11px] uppercase tracking-wide sm:tracking-widest text-center dx-break ${method.id === m.id ? 'text-white' : 'text-muted'}`}>{m.label}</span>
                      </button>
                    ))}
                  </div>

                  {isOnline && <p className="mt-6 text-sm text-muted">You pay on the secure page of our payment provider. We never see your card number. The kitchen starts when your payment arrives.</p>}
                  <RewardPicker loyalty={loyalty} food={quote?.itemsPrice ?? subtotal} value={rewardId} onChange={setRewardId} />

                  {isTransfer && (
                    <div className="mt-8 sm:mt-10 p-5 sm:p-8 card-premium bg-gold/5 border border-gold/20 rounded-[1.5rem] sm:rounded-[2.5rem] animate-in fade-in slide-in-from-bottom-4">
                      <div className="text-center space-y-6">
                        <p className="text-muted text-xs font-medium">Please send {total !== null ? `Rs. ${total}` : 'the total amount'} to the {method.label} account below, then enter the reference.</p>
                        <div className="text-lg sm:text-3xl font-black text-gold tracking-wide sm:tracking-[0.15em] bg-black/40 p-4 sm:p-6 rounded-2xl border border-white/5 shadow-inner dx-break">
                          {method.account}
                        </div>
                        {accountTitle && <p className="text-sm text-muted">Account name: <span className="text-white font-bold">{accountTitle}</span></p>}
                        <div className="space-y-3 text-left">
                          <label htmlFor="checkout-payment-ref" className="dx-label">Transaction Reference</label>
                          <input
                            id="checkout-payment-ref"
                            type="text"
                            aria-describedby="checkout-payment-ref-hint"
                            placeholder="Enter TRX-ID / REF-ID"
                            value={paymentRef}
                            onChange={(e) => setPaymentRef(e.target.value)}
                            className="w-full bg-white/[0.03] border border-white/10 rounded-2xl p-4 sm:p-5 min-h-[52px] focus:border-gold outline-none text-white transition-all text-center font-black tracking-wide sm:tracking-widest shadow-inner placeholder:text-muted"
                          />
                          <p id="checkout-payment-ref-hint" className="text-xs text-muted ml-1">Enter the TRX-ID from your payment app. The restaurant checks it before your order is marked as paid.</p>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col-reverse sm:flex-row gap-3 sm:gap-4 mt-10 sm:mt-12 dx-sticky-action sm:static bg-charcoal/95 sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none -mx-2 px-2 pt-3 sm:mx-0 sm:px-0 sm:pt-0 rounded-t-3xl sm:rounded-none sm:pb-0">
                    <button onClick={prevStep} className="flex-1 min-h-[52px] bg-white/5 text-muted hover:text-white font-black py-4 sm:py-5 rounded-[2rem] border border-white/5 flex items-center justify-center gap-2 uppercase tracking-[0.15em] text-[11px] transition-all">
                      <ChevronLeft className="w-4 h-4" /> Go Back
                    </button>
                    <button
                      onClick={nextStep}
                      disabled={!canReview}
                      className="flex-[2] bg-gold text-charcoal font-black py-5 rounded-[2rem] border border-gold/20 flex items-center justify-center gap-3 uppercase tracking-[0.2em] text-xs shadow-2xl shadow-gold/20 hover:opacity-90 active:scale-95 disabled:opacity-20 transition-all"
                    >
                      Review Order <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-8"
              >
                <div className="card-premium p-5 sm:p-10 shadow-2xl group hover:border-gold/20 transition-all">
                  <h2 className="text-2xl sm:text-3xl font-serif font-black text-white mb-8 sm:mb-10 border-b border-white/5 pb-6 sm:pb-8">Order Review</h2>
                  <div className="space-y-4 sm:space-y-8 sm:max-h-[400px] sm:overflow-y-auto sm:pr-6 custom-scrollbar mb-8 sm:mb-10">
                    {cartItems.map((item, i) => (
                      <div key={i} className="flex flex-wrap items-center gap-4 sm:gap-8 group/item bg-white/[0.01] p-3 sm:p-4 rounded-3xl border border-white/5">
                        <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 relative">
                          <img src={item.image} alt={item.name} className="w-full h-full object-cover rounded-2xl shadow-lg" />
                          <div className="absolute inset-0 rounded-2xl border border-white/10 group-hover/item:border-gold/30 transition-colors"></div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-serif font-bold text-white text-lg sm:text-xl mb-1 dx-break">{item.name}</h4>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted font-black uppercase tracking-wide">
                            <span>Qty: {item.qty}</span>
                            {[item.variantName || item.selectedVariant?.name, ...(item.selectedOptions || []).map((o) => o.optionName)].filter(Boolean).map((text) => <React.Fragment key={text}><span className="w-1 h-1 bg-white/10 rounded-full"></span><span>{text}</span></React.Fragment>)}
                            <span className="w-1 h-1 bg-white/10 rounded-full"></span>
                            <span>Rs. {item.price} each</span>
                          </div>
                        </div>
                        <div className="font-black text-gold text-base sm:text-xl tracking-tighter shrink-0">Rs. {item.qty * (quote?.items[i]?.price ?? item.price)}</div>
                        <input
                          type="text"
                          maxLength={300}
                          aria-label={`Note for ${item.name}`}
                          placeholder="Note for this dish, e.g. no onions (optional)"
                          value={itemNotes[i] || ''}
                          onChange={(e) => setItemNotes({ ...itemNotes, [i]: e.target.value })}
                          className="dx-input w-full text-sm"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="pt-10 border-t border-white/5">
                    <div className="card-premium bg-gold/5 border border-gold/10 p-5 sm:p-8 flex items-start sm:items-center gap-4 sm:gap-6">
                      <div className="w-14 h-14 bg-gold/10 rounded-2xl flex items-center justify-center border border-gold/20 shrink-0 shadow-lg">
                        <MapPin className="text-gold w-6 h-6" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-gold/60 font-black uppercase tracking-[0.2em] text-[10px] mb-2 opacity-80">{isPickup ? 'Pickup' : 'Delivery Address'}</p>
                        <p className="text-white font-serif font-bold text-xl sm:text-2xl dx-break mb-1">{isPickup ? collectAt : addressText({ ...(chosen || { address: shippingAddress.address }), area: shippingAddress.area })}</p>
                        <p className="text-muted text-sm">Phone: {shippingAddress.phoneNumber}</p>
                        <p className="text-muted text-sm">Payment: {method.label}{isTransfer ? `, reference ${paymentRef.trim()}` : ''}</p>
                        {orderNote && <p className="text-muted text-sm dx-break">Note: {orderNote}</p>}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row gap-3 sm:gap-4 mt-10 sm:mt-12 dx-sticky-action sm:static bg-charcoal/95 sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none -mx-2 px-2 pt-3 sm:mx-0 sm:px-0 sm:pt-0 rounded-t-3xl sm:rounded-none sm:pb-0">
                    <button type="button" onClick={prevStep} disabled={isSubmitting} className="flex-1 min-h-[52px] bg-white/5 text-muted hover:text-white font-black py-4 sm:py-5 rounded-[2rem] border border-white/5 flex items-center justify-center gap-2 uppercase tracking-[0.15em] text-[11px] transition-all disabled:opacity-40">
                      <ChevronLeft className="w-4 h-4" /> Go Back
                    </button>
                    <button
                      type="button"
                      onClick={submitHandler}
                      disabled={isSubmitting || total === null || Boolean(problem)}
                      aria-busy={isSubmitting}
                      className="flex-[2] bg-crimson text-white font-black py-5 rounded-[2rem] flex items-center justify-center gap-4 shadow-2xl shadow-crimson/20 active:scale-95 hover:opacity-90 transition-all disabled:opacity-30 uppercase tracking-[0.2em] text-xs"
                    >
                      {isSubmitting ? <><Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" /> Placing order...</> : isOnline ? 'Confirm and pay' : 'Confirm Order'}
                      {!isSubmitting && <CheckCircle className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="lg:col-span-2 min-w-0">
          <div className="card-premium p-6 sm:p-10 lg:sticky lg:top-28 shadow-2xl bg-[#1a1a1a]/40 group hover:border-gold/30">
            <h3 className="text-2xl font-serif font-black text-white mb-10 border-b border-white/10 pb-6 uppercase tracking-widest">Summary</h3>
            <div className="space-y-6 mb-10">
              <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1 text-muted font-bold uppercase tracking-wide sm:tracking-widest text-sm">
                <span>Cart Subtotal</span>
                <span className="text-white text-base font-black">Rs. {quote?.itemsPrice ?? subtotal}</span>
              </div>
              {quote?.discount > 0 && (
                <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1 text-muted font-bold uppercase tracking-wide sm:tracking-widest text-sm">
                  <span>Reward, {quote.reward?.points} points</span>
                  <span className="text-success text-base font-black">−Rs. {quote.discount}</span>
                </div>
              )}
              <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1 text-muted font-bold uppercase tracking-wide sm:tracking-widest text-sm">
                <span>Tax</span>
                <span className="text-white text-base font-black">{quote ? `Rs. ${quote.taxPrice}` : '…'}</span>
              </div>
              <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1 text-muted font-bold uppercase tracking-wide sm:tracking-widest text-sm">
                <span>{isPickup ? 'Pickup' : 'Delivery Fee'}</span>
                <span className={`text-base font-black ${quote?.shippingPrice === 0 ? 'text-success' : 'text-white'}`}>
                  {!quote ? '…' : quote.shippingPrice === null ? 'Choose an area' : quote.shippingPrice === 0 ? 'FREE' : `Rs. ${quote.shippingPrice}`}
                </span>
              </div>
            </div>
            <div className="pt-10 border-t border-white/10 flex flex-col gap-2">
              <p className="text-sm font-black uppercase tracking-[0.3em] text-gold/60 mb-2">Total Amount</p>
              <p className="text-4xl sm:text-6xl font-serif font-black text-gold tracking-tighter leading-none dx-break">{total === null ? '…' : `Rs. ${total.toFixed(0)}`}</p>
              {pricesChanged && <p role="status" className="text-sm text-warning mt-2">Prices have changed since you filled your cart. This is the new total.</p>}
              {problem && (quoteError || (isPickup ? branchId || !branches.length : shippingAddress.area)) && (
                <div role="alert" className="dx-alert-error mt-4">
                  <p className="flex-1">{problem}</p>
                  {quoteError && <button type="button" onClick={reloadQuote} className="dx-btn-ghost shrink-0">Try again</button>}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Checkout;
