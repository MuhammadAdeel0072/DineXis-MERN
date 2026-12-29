import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { startOnlinePayment } from '../services/paymentService';

/** Goes to the payment provider's page for an order that waits for its payment. */
const PayOnline = ({ orderId, label = 'Pay now', onPaid, className = '' }) => {
  const [state, setState] = useState({ busy: false, error: '' });
  const go = async () => {
    setState({ busy: true, error: '' });
    try {
      const { url, paid } = await startOnlinePayment(orderId);
      if (paid) { setState({ busy: false, error: '' }); onPaid?.(); return; }
      window.location.assign(url);
    } catch (error) {
      setState({ busy: false, error: error.response?.data?.message || 'The payment page could not be opened. Check your connection and try again.' });
    }
  };
  return (
    <div className={className}>
      <button type="button" onClick={go} disabled={state.busy} className="dx-btn-primary w-full">{state.busy ? 'Opening the payment page…' : label}{!state.busy && <ExternalLink className="w-4 h-4" aria-hidden="true" />}</button>
      {state.error && <p role="alert" className="dx-field-error dx-break">{state.error}</p>}
    </div>
  );
};

export default PayOnline;
