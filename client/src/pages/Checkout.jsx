import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreditCard, Loader2, MapPin, Store, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import AddressPicker from '../components/AddressPicker';
import OrderItems from '../components/OrderItems';
import RewardPicker from '../components/RewardPicker';
import { ActionBar, Bars, Choice, Notice, PageHead, Sum, Working } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useCart } from '../hooks/useCart';
import { useQuote } from '../hooks/useQuote';
import { useZones, zoneOf } from '../hooks/useZones';
import { getLoyalty } from '../services/loyaltyService';
import { afterSaves } from '../services/cartSaves';
import { createOrder } from '../services/orderService';
import { getPaymentConfig, startOnlinePayment } from '../services/paymentService';
import { useBranches, useBusinessSettings } from '../services/settingsService';
import { addAddress } from '../services/userService';
import { addressText } from '../utils/addressText';
import { checkoutDone, checkoutId } from '../utils/checkoutTry';
import { money } from '../utils/money';
import { PHONE_HELP, mobileNumber, savedPhone } from '../utils/phone';

const Row = ({ icon: Icon, title, text, onChange, what }) => (
  <div className="flex items-center gap-4 py-2">
    <span className="dx-tile"><Icon className="w-5 h-5" aria-hidden="true" /></span>
    <p className="flex-1 min-w-0"><span className="block font-semibold dx-break">{title}</span>{text && <span className="block text-sm text-soft dx-break">{text}</span>}</p>
    <button type="button" onClick={onChange} aria-label={`Change ${what}`} className="dx-btn-ghost dx-small">Change</button>
  </div>
);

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
    phoneNumber: savedPhone(profile),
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
    { id: 'cod', label: isPickup ? 'Cash at counter' : 'Cash on delivery', account: true },
    { id: 'Online', label: 'Card or bank app', account: paymentConfig?.online },
    { id: 'EasyPaisa', label: 'EasyPaisa', account: paymentConfig?.easypaisaNumber },
    { id: 'JazzCash', label: 'JazzCash', account: paymentConfig?.jazzcashNumber },
    { id: 'Bank', label: 'Bank transfer', account: paymentConfig?.bankAccount && `${paymentConfig.bankName || 'Bank'} - ${paymentConfig.bankAccount}` },
  ].filter((m) => m.account); // only accounts the restaurant has set up
  const method = methods.find((m) => m.id === paymentMethod) || methods[0];
  const isOnline = method.id === 'Online';
  const isTransfer = method.id !== 'cod' && !isOnline;
  const { quote, error: quoteError, reload: reloadQuote } = useQuote({ cartItems, orderType, area: isPickup ? undefined : shippingAddress.area, branchId: isPickup && branchId ? branchId : undefined, paymentMethod: method.id, rewardId });
  const total = quote?.totalPrice ?? null;
  const pricesChanged = quote && quote.itemsPrice !== subtotal;
  const problem = quoteError || quote?.problem;
  // Never a figure that may still change: a grey bar until the restaurant's answer is here.
  const waiting = quoteError ? 'Not known' : <Working />;
  const accountTitle = method.id === 'Bank' ? paymentConfig?.accountTitle : '';
  const canReview = !isTransfer || paymentRef.trim().length >= 4;

  useEffect(() => {
    if (cartItems.length === 0 && !isSuccess) {
      navigate('/cart');
    }
  }, [cartItems, navigate, isSuccess]);

  const goTo = (next) => { setStep(next); setDeliveryError(''); window.scrollTo(0, 0); };

  const submitHandler = async () => {
    if (isSubmitting) return;
    if (!shippingAddress.phoneNumber || (!isPickup && !shippingAddress.address)) {
      return toast.error(isPickup ? 'A phone number is required' : 'Phone and Address are required');
    }

    setIsSubmitting(true);
    const loadingToast = toast.loading('Placing your order…');
    try {
      const orderData = {
        orderItems: cartItems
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
          phoneNumber: mobileNumber(shippingAddress.phoneNumber),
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

      const order = await afterSaves(() => createOrder(orderData));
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
      const errorMsg = error.response?.data?.message || error.message || 'Your order could not be placed. Please try again.';
      toast.error(errorMsg);
      if (error.response) reloadQuote(); // show what it costs now
      console.error('Order submission failure:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const toPayment = () => {
    const { phoneNumber, address, area } = shippingAddress;
    const wrong = !phoneNumber || (!isPickup && !address) ? (isPickup ? 'A phone number is required.' : 'Phone number and address are both required.')
      : !isPickup && zones?.length && !zoneOf(zones, area) ? 'Choose your delivery area.'
        : !isPickup && problem ? problem
          : !mobileNumber(phoneNumber) ? PHONE_HELP
            : isPickup && branches.length > 0 && !branchId ? 'Please choose where you will collect your order.' : '';
    if (wrong) setDeliveryError(wrong); else goTo(2);
  };
  const copyAccount = () => navigator.clipboard.writeText(method.account.split(' - ').at(-1)).then(() => toast.success('Copied')).catch(() => toast.error('Could not copy. Please write it down.'));
  const placeText = isPickup ? collectAt : addressText({ ...(chosen || { address: shippingAddress.address }), area: shippingAddress.area });
  // Without an area there is nothing wrong yet, only something left to choose.
  const showProblem = problem && problem !== deliveryError && (quoteError || (isPickup ? branchId || !branches.length : shippingAddress.area));

  return (
    <div className="dx-wide pb-6 lg:pb-10">
      <PageHead title="Checkout" onBack={() => (step > 1 ? goTo(step - 1) : navigate('/cart'))} className="!pb-3 md:!pb-6" />
      <Bars label="Checkout progress" now={step - 1} steps={[isPickup ? 'Pickup' : 'Delivery', 'Payment', 'Review']} />
      <div className="grid md:grid-cols-[1fr_300px] lg:grid-cols-[1fr_400px] gap-x-6 lg:gap-x-12 items-start mt-5 md:mt-8">
        <div key={step} className="dx-rise min-w-0">
          {step === 1 && (
            <div className="space-y-6">
              {settings?.pickupEnabled && (
                <fieldset>
                  <legend className="sr-only">How would you like your order?</legend>
                  <div className="grid grid-cols-2 gap-3">
                    {[['delivery', 'Delivery', 'To your door'], ['pickup', 'Pickup', 'You collect it']].map(([id, title, text]) => <Choice key={id} name="order-type" title={title} text={text} className="px-4 gap-3" checked={orderType === id} onChange={() => { setOrderType(id); setDeliveryError(''); }} />)}
                  </div>
                </fieldset>
              )}
              {isPickup && branches.length > 0 && (
                <div>
                  <label htmlFor="checkout-branch" className="dx-label">Where will you collect it?</label>
                  <select id="checkout-branch" value={branchId} aria-invalid={Boolean(deliveryError) && !branchId} onChange={(e) => { setBranchId(e.target.value); setDeliveryError(''); }} className="dx-input">
                    <option value="">Choose a branch</option>
                    {branches.map((b) => <option key={b._id} value={b._id}>{b.name}{b.address && `, ${b.address}`}{b.isPaused && ' (no online orders now)'}</option>)}
                  </select>
                </div>
              )}
              {!isPickup && <AddressPicker saved={saved} zones={zones} value={shippingAddress} invalid={Boolean(deliveryError)} onChange={changeAddress} />}
              <div>
                <label htmlFor="checkout-phone" className="dx-label">Phone number</label>
                <input id="checkout-phone" type="tel" autoComplete="tel" aria-describedby="checkout-phone-hint" aria-invalid={/phone|mobile/i.test(deliveryError)} className="dx-input" placeholder="0300 1234567" value={shippingAddress.phoneNumber} onChange={(e) => changeAddress({ phoneNumber: e.target.value })} />
                <p id="checkout-phone-hint" className="dx-hint">{isPickup ? 'We call this number when your food is ready.' : 'The rider calls this number.'}</p>
              </div>
              <div>
                <label htmlFor="checkout-note" className="dx-label">Note for the restaurant (optional)</label>
                <input id="checkout-note" type="text" maxLength={500} className="dx-input" placeholder="e.g. ring the bell twice" value={orderNote} onChange={(e) => setOrderNote(e.target.value)} />
              </div>
            </div>
          )}

          {step === 2 && (
            <>
              <fieldset className="space-y-3">
                <legend className="sr-only">How would you like to pay?</legend>
                {methods.map((m) => (
                  <div key={m.id} className="space-y-3">
                    <Choice name="payment" title={m.label} checked={method.id === m.id} onChange={() => setPaymentMethod(m.id)} text={m.id === 'cod' ? `Pay ${isPickup ? 'at the counter' : 'the rider'}${total !== null && method.id === 'cod' ? ` ${money(total)}` : ''}` : m.id === 'Online' ? 'On our payment provider’s secure page' : 'Send, then enter the reference'} />
                    {method.id === m.id && isTransfer && (
                      <div className="dx-rise space-y-4 pb-3">
                        <Notice kind="info" title={`Send ${total !== null ? money(total) : 'the total'} to ${m.account}`} action={<button type="button" onClick={copyAccount} className="dx-btn-ghost dx-small">Copy</button>}>{accountTitle || m.label}</Notice>
                        <div>
                          <label htmlFor="checkout-payment-ref" className="dx-label">Transaction reference</label>
                          <input id="checkout-payment-ref" type="text" autoComplete="off" aria-describedby="checkout-payment-ref-hint" className="dx-input" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} />
                          <p id="checkout-payment-ref-hint" className="dx-hint">You find it in your {m.id === 'Bank' ? 'bank' : m.label} app. The restaurant checks it before your order counts as paid.</p>
                        </div>
                      </div>
                    )}
                    {method.id === m.id && isOnline && <p className="dx-hint px-2 pb-2">We never see your card number. The kitchen starts when your payment arrives.</p>}
                  </div>
                ))}
              </fieldset>
              <RewardPicker loyalty={loyalty} food={quote?.itemsPrice ?? subtotal} value={rewardId} onChange={setRewardId} />
            </>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <section aria-label="Dishes" className="dx-card p-4 md:p-6"><OrderItems items={cartItems} priceOf={(item, i) => quote?.items[i]?.price ?? item.price} /></section>
              <Row icon={isPickup ? Store : MapPin} title={chosen && !isPickup ? chosen.label || 'Saved address' : isPickup ? 'Pickup' : 'Delivery'} text={`${placeText} · ${mobileNumber(shippingAddress.phoneNumber)}`} what={isPickup ? 'pickup' : 'delivery'} onChange={() => goTo(1)} />
              <Row icon={isOnline ? CreditCard : Wallet} title={method.label} text={isTransfer ? paymentRef.trim() : ''} what="payment" onChange={() => goTo(2)} />
              {orderNote && <p className="text-sm text-soft dx-break px-1">Note: {orderNote}</p>}
            </div>
          )}
        </div>

        <section aria-labelledby="summary-title" className="mt-6 md:mt-0 md:sticky md:top-6 md:bg-card md:border md:border-line md:rounded-[28px] md:shadow-float md:p-6">
          <h2 id="summary-title" className="sr-only md:not-sr-only md:font-sans md:font-bold md:text-lg md:tracking-normal">Order summary</h2>
          <dl className={`space-y-2.5 md:mt-3 ${step < 3 ? 'hidden md:block' : ''}`}>
            <Sum label="Food" value={quote?.itemsPrice ?? subtotal} />
            {quote?.discount > 0 && <Sum label={`Reward, ${quote.reward?.points} points`} value={-quote.discount} />}
            <Sum label="Tax" value={quote ? quote.taxPrice : waiting} />
            {!isPickup && <Sum label="Delivery" value={!quote ? waiting : quote.shippingPrice === null ? 'Choose an area' : quote.shippingPrice === 0 ? 'Free' : quote.shippingPrice} />}
            <Sum strong label="Total" value={total ?? (quote ? 'Choose an area' : waiting)} />
          </dl>
          {pricesChanged && <Notice kind="warning" className="mt-4">Prices have changed since you filled your cart. This is the new total.</Notice>}
          {showProblem && <Notice kind="error" className="mt-4" action={quoteError && <button type="button" onClick={reloadQuote} className="dx-btn-ghost dx-small">Try again</button>}>{problem}</Notice>}
          <ActionBar className="md:mt-5">
            {deliveryError && step === 1 && <Notice kind="error" className="mb-3">{deliveryError}</Notice>}
            {step < 3 && <p className="md:hidden flex justify-between text-sm mb-2.5"><span className="text-soft">{quote?.discount > 0 ? `Total, with ${money(-quote.discount)}` : 'Total'}</span><strong>{total === null ? (quote ? 'Choose an area' : waiting) : money(total)}</strong></p>}
            {step === 1 && <button type="button" onClick={toPayment} className="dx-btn-primary w-full">Continue to payment</button>}
            {step === 2 && <button type="button" onClick={() => goTo(3)} disabled={!canReview} className="dx-btn-primary w-full">Review order</button>}
            {step === 3 && <button type="button" onClick={submitHandler} disabled={isSubmitting || total === null || Boolean(problem)} aria-busy={isSubmitting} className="dx-btn-primary w-full">{isSubmitting ? <><Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />Placing your order…</> : `${isOnline ? 'Confirm and pay' : 'Place order'}${total === null ? '' : ` · ${money(total)}`}`}</button>}
          </ActionBar>
        </section>
      </div>
    </div>
  );
};

export default Checkout;
