import { useEffect, useState } from 'react';
import api from '../services/api';
import { rupees } from '../utils/orderText';
import { differs, leftToPay } from '../utils/billMath';
import SplitPaymentForm from './SplitPaymentForm';

const TRANSFERS = [['EasyPaisa', 'easypaisaNumber'], ['JazzCash', 'jazzcashNumber'], ['Bank', 'bankAccount']];

/**
 * Take a payment for a bill: an order, or the server's quote. onPay receives { method, tendered } or
 * { method, reference, received }, or { parts } when the bill is split.
 */
const PaymentForm = ({ bill, busy, onPay }) => {
  const [accounts, setAccounts] = useState({});
  const [method, setMethod] = useState('cash');
  const [tendered, setTendered] = useState('');
  const [reference, setReference] = useState('');
  const [received, setReceived] = useState(false);
  const [split, setSplit] = useState(false);

  useEffect(() => { api.get('/payments/config').then((res) => setAccounts(res.data)).catch(() => {}); }, []);

  const total = leftToPay(bill, method).amount;
  const cash = method === 'cash';
  const change = Number(tendered) - total;
  const submit = (event) => {
    event.preventDefault();
    onPay(cash ? { method, tendered: Number(tendered) } : { method, reference: reference.trim(), received });
  };
  // Useful notes: the exact amount, then the next round ones.
  const quick = [...new Set([total, ...[100, 500, 1000, 5000].map((note) => Math.ceil(total / note) * note)])];

  const methods = ['cash', ...TRANSFERS.filter(([, field]) => accounts[field]).map(([id]) => id)];

  return (
    <div className="space-y-4">
      {!(split && differs(bill)) && <p className="text-3xl font-bold text-gold text-center">{rupees(total)}</p>}
      {differs(bill) && !split && <p className="text-sm text-muted text-center">The tax depends on how the guest pays.</p>}
      {/* Cash is one part, so splitting needs another way to pay. */}
      {methods.length > 1 && <button type="button" aria-pressed={split} onClick={() => setSplit(!split)} className="dx-btn-ghost w-full">{split ? 'Pay in one way' : 'Split the bill'}</button>}
      {split ? <SplitPaymentForm bill={bill} methods={methods} busy={busy} onPay={onPay} /> : (
        <form onSubmit={submit} className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="How does the guest pay?">
            {methods.map((id) => (
              <button key={id} type="button" aria-pressed={method === id} onClick={() => setMethod(id)} className={`min-h-[44px] flex-1 px-4 rounded-xl text-sm font-bold border ${method === id ? 'bg-gold text-charcoal border-gold' : 'text-soft-white border-white/10'}`}>
                {{ cash: 'Cash', Bank: 'Bank transfer' }[id] || id}{differs(bill) && <span className="block text-xs font-normal">{rupees(leftToPay(bill, id).amount)}</span>}
              </button>
            ))}
          </div>
          {cash ? (
            <>
              <div>
                <label htmlFor="pay-tendered" className="dx-label">Cash from the guest (Rs.)</label>
                <input id="pay-tendered" data-autofocus type="number" min={total} step="any" required value={tendered} onChange={(e) => setTendered(e.target.value)} className="dx-input" />
              </div>
              <div className="flex flex-wrap gap-2">
                {quick.map((amount) => <button key={amount} type="button" onClick={() => setTendered(String(amount))} className="dx-btn-ghost text-xs">{rupees(amount)}</button>)}
              </div>
              {tendered !== '' && change >= 0 && <p role="status" className="text-lg text-soft-white">Give back <strong>{rupees(change)}</strong></p>}
            </>
          ) : (
            <>
              <div>
                <label htmlFor="pay-reference" className="dx-label">Payment reference</label>
                <input id="pay-reference" required minLength={4} maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} className="dx-input" />
              </div>
              <label className="flex items-start gap-3 text-sm text-soft-white">
                <input type="checkbox" checked={received} onChange={(e) => setReceived(e.target.checked)} className="w-5 h-5 shrink-0 accent-[#d4af37]" />
                I have seen {rupees(total)} arrive in our account. Leave this empty to check it later under Payments.
              </label>
            </>
          )}
          <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : cash || received ? 'Record payment' : 'Save, check later'}</button>
        </form>
      )}
    </div>
  );
};

export default PaymentForm;
