import { useState } from 'react';
import { sendPaymentReference } from '../services/orderService';
import { money } from '../utils/money';
import { methodText } from '../utils/paymentText';
import { Notice } from './ui';

/** After a transfer was not found, the customer can send the right reference. */
const PaymentRetry = ({ order, note }) => {
  const [reference, setReference] = useState('');
  const [state, setState] = useState('open');
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    if (reference.trim().length < 4) { setError('This looks too short. Copy the whole reference.'); return; }
    setState('saving'); setError('');
    try {
      await sendPaymentReference(order.orderId || order._id, reference.trim());
      setState('sent');
    } catch (err) {
      setError(err.response?.data?.message || 'The reference could not be sent. Please try again.');
      setState('open');
    }
  };
  if (state === 'sent') return <Notice kind="success" title="Thank you">We will check your payment again.</Notice>;
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Notice kind="error" title="We could not find your payment">Order #{order.orderNumber} · {money(order.totalPrice)} · {methodText(order.paymentMethod)}{note ? `. ${note}` : ''}</Notice>
      <p className="dx-help">Open your payment app, find the transfer and copy its reference. Your order is kept while you check.</p>
      <div>
        <label htmlFor="payment-reference" className="dx-label">Transaction reference</label>
        <input id="payment-reference" className="dx-input" autoComplete="off" maxLength={200} aria-invalid={Boolean(error)} aria-describedby={error ? 'payment-reference-error' : undefined} value={reference} onChange={(e) => { setReference(e.target.value); setError(''); }} />
        {error && <p id="payment-reference-error" role="alert" className="dx-field-error">{error}</p>}
      </div>
      <button type="submit" disabled={state === 'saving'} className="dx-btn-primary w-full">{state === 'saving' ? 'Sending…' : 'Send again'}</button>
    </form>
  );
};

export default PaymentRetry;
