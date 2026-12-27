import { useState } from 'react';
import toast from 'react-hot-toast';
import { sendPaymentReference } from '../services/orderService';

/** After a transfer was not found, the customer can send the right reference. */
const PaymentRetry = ({ orderId, note }) => {
  const [reference, setReference] = useState('');
  const [state, setState] = useState('open');
  const submit = async (event) => {
    event.preventDefault();
    setState('saving');
    try {
      await sendPaymentReference(orderId, reference.trim());
      setState('sent');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not send the reference. Please try again.');
      setState('open');
    }
  };
  if (state === 'sent') return <p role="status" className="text-sm text-white mt-4">Thank you. We will check your payment again.</p>;
  return (
    <form onSubmit={submit} className="mt-4 space-y-2">
      <p role="alert" className="text-sm text-error dx-break">We could not find your payment{note ? `: ${note}` : '.'}</p>
      <label htmlFor="payment-reference" className="text-sm text-muted block">Enter the reference from your payment app</label>
      <div className="flex flex-wrap gap-2">
        <input id="payment-reference" className="dx-input flex-1 min-w-[10rem]" required minLength={4} maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} />
        <button type="submit" disabled={state === 'saving'} className="dx-btn-primary">{state === 'saving' ? 'Sending…' : 'Send'}</button>
      </div>
    </form>
  );
};

export default PaymentRetry;
