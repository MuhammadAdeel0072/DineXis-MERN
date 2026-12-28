import { useEffect, useRef, useState } from 'react';
import { CheckCircle, CircleAlert, Hourglass } from 'lucide-react';
import { getOnlinePayment } from '../services/paymentService';
import PayOnline from './PayOnline';

const EVERY = 4000;
const TRIES = 45; // about three minutes

/**
 * After the payment page: asks the restaurant's server, which asks the
 * provider, until it is clear whether the order was paid.
 */
const OnlinePaymentStatus = ({ order, cancelled, onPaid }) => {
  const [state, setState] = useState(cancelled ? 'left' : 'open');
  const [asking, setAsking] = useState(!cancelled);
  const [round, setRound] = useState(0);
  const paid = useRef(onPaid);
  useEffect(() => { paid.current = onPaid; });
  useEffect(() => {
    if (!asking) return undefined;
    let current = true;
    let timer;
    let tries = 0;
    const ask = async () => {
      let seen = 'unsure';
      try { seen = (await getOnlinePayment(order.orderId)).state; } catch { /* asked again below */ }
      if (!current) return;
      setState(seen);
      if (seen === 'paid') { paid.current?.(); return; }
      if (['checking', 'cancelled'].includes(seen)) return;
      tries += 1;
      if (tries < TRIES) timer = setTimeout(ask, EVERY); else setAsking(false);
    };
    ask();
    return () => { current = false; clearTimeout(timer); };
  }, [asking, round, order.orderId]);

  const [Icon, title, text] = {
    paid: [CheckCircle, 'Payment received', 'Thank you. Your order is with the restaurant.'],
    checking: [CircleAlert, 'We are checking your payment', 'We received a payment that needs checking. Please do not pay again. The restaurant will contact you.'],
    cancelled: [CircleAlert, 'This order was cancelled', 'It was not paid in time. If money was taken from your account, the restaurant gives it back.'],
    left: [Hourglass, 'Your order is not paid yet', 'You left the payment page. The restaurant starts when your order is paid.'],
    unsure: [Hourglass, 'We cannot reach the payment service', 'We keep trying. If you have already paid, please do not pay again.'],
    open: [Hourglass, asking ? 'Waiting for your payment' : 'We have not received your payment', asking ? 'This takes a few seconds after you pay.' : 'If you have already paid, check again in a few minutes. Your order is kept for a while.'],
  }[state];
  const isOpen = ['left', 'open'].includes(state);
  return (
    <div className="w-full max-w-2xl flex flex-col items-center text-center">
      <div className="bg-gold/10 p-6 sm:p-8 rounded-full border border-gold/20 mb-8"><Icon className="w-12 h-12 sm:w-16 sm:h-16 text-gold" aria-hidden="true" /></div>
      <h1 className="text-3xl sm:text-5xl font-serif font-black mb-4 text-white tracking-tight">{title}</h1>
      <p className="text-lg text-muted leading-relaxed" role="status">{text}</p>
      <p className="text-white mt-4">Order #{order.orderNumber}, Rs. {order.totalPrice}</p>
      {(isOpen || state === 'unsure') && (
        <div className="mt-8 w-full max-w-sm space-y-3">
          {isOpen && <PayOnline orderId={order.orderId} label={state === 'left' ? 'Pay now' : 'Open the payment page again'} onPaid={onPaid} />}
          {!asking && <button type="button" onClick={() => { setAsking(true); setRound((n) => n + 1); }} className="dx-btn-ghost w-full min-h-[52px]">I have paid, check again</button>}
        </div>
      )}
    </div>
  );
};

export default OnlinePaymentStatus;
