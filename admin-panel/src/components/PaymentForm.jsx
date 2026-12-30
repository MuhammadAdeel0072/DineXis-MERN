import { useEffect, useState } from 'react';
import api from '../services/api';
import { rupees } from '../utils/orderText';
import { differs, leftToPay } from '../utils/billMath';
import { Pairs } from './ui';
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

  const breakdown = !split && !differs(bill) && [['Food', bill.itemsPrice], ['Tax', bill.taxPrice], ['Delivery', bill.shippingPrice], ['Discount', -bill.discount], ['Paid so far', -bill.paidAmount]].filter(([, amount]) => amount).map(([name, amount]) => [name, rupees(amount)]);
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-[22px] items-start">
      <aside className="dx-card p-5 md:p-[22px] lg:order-last shadow-[0_10px_28px_rgba(107,66,26,0.09)]">
        <h3 className="dx-h3 mb-4">Bill</h3>
        {breakdown && <Pairs rows={breakdown} className="mb-3" />}
        {!(split && differs(bill)) && <p className="flex items-baseline justify-between gap-4 font-bold"><span>To pay</span><span className="dx-h2">{rupees(total)}</span></p>}
        {differs(bill) && <p className="text-sm text-soft mt-2">The tax depends on how the guest pays.</p>}
        {/* Cash is one part, so splitting needs another way to pay. */}
        {methods.length > 1 && <button type="button" aria-pressed={split} onClick={() => setSplit(!split)} className="dx-btn-ghost w-full mt-4">{split ? 'Pay in one way' : 'Split the bill'}</button>}
      </aside>
      <section aria-label="Payment" className="dx-card p-5 md:p-[22px]">
      {split ? <><h3 className="dx-h3 mb-4">Split the bill</h3><SplitPaymentForm bill={bill} methods={methods} busy={busy} onPay={onPay} /></> : (
        <form onSubmit={submit} className="space-y-4">
          <h3 className="dx-h3">How does the guest pay?</h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label="How does the guest pay?">
            {methods.map((id) => (
              <button key={id} type="button" aria-pressed={method === id} onClick={() => setMethod(id)} className="dx-chip flex-col !gap-0 !h-auto py-1.5">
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
                {quick.map((amount) => <button key={amount} type="button" aria-pressed={Number(tendered) === amount} onClick={() => setTendered(String(amount))} className="dx-chip">{rupees(amount)}</button>)}
              </div>
              {tendered !== '' && change >= 0 && <p role="status" className="bg-ok-bg text-ok rounded-[20px] px-[18px] py-4 font-semibold">Give back <strong className="block dx-display">{rupees(change)}</strong></p>}
            </>
          ) : (
            <>
              <div>
                <label htmlFor="pay-reference" className="dx-label">Payment reference</label>
                <input id="pay-reference" required minLength={4} maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} className="dx-input" />
              </div>
              <label className="flex items-start gap-3 text-sm text-ink">
                <input type="checkbox" checked={received} onChange={(e) => setReceived(e.target.checked)} className="w-5 h-5 shrink-0" />
                I have seen {rupees(total)} arrive in our account. Leave this empty to check it later under Payments.
              </label>
            </>
          )}
          <button type="submit" disabled={busy} className="dx-btn-primary dx-big">{busy ? 'Saving…' : cash || received ? 'Record payment' : 'Save, check later'}</button>
        </form>
      )}
      </section>
    </div>
  );
};

export default PaymentForm;
