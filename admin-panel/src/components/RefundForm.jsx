import { useEffect, useState } from 'react';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Pairs } from './ui';
import { errorText } from '../utils/orderText';
import { accountName, leftOf, money, personName, toPaisa } from '../utils/moneyText';

const ACCOUNTS = ['EasyPaisa', 'JazzCash', 'Bank'];
// What is still on its way back through the payment provider cannot be promised twice.
const freeOf = (payment) => toPaisa(leftOf(payment) - (payment.refundsWaiting || 0));
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Record money given back. A split bill shows each of its payments, so every
 * part can go back the way it came. onRefund receives the request body.
 */
const RefundForm = ({ row, busy, onRefund }) => {
  const { can } = useAuth();
  const [lines, setLines] = useState(null); // one for each payment that has money left
  const [whole, setWhole] = useState(true);
  const [reason, setReason] = useState('');
  const [drawers, setDrawers] = useState([]);
  const [error, setError] = useState('');
  const [requestId] = useState(newId); // the same refund, however often it is sent

  useEffect(() => {
    let current = true;
    api.get('/shifts', { params: { status: 'open', limit: 100 } }).then((res) => { if (current) setDrawers(res.data.shifts); }).catch(() => {});
    api.get(`/payments/orders/${row.order._id}`).then((res) => {
      if (!current) return;
      // An order from before payments were recorded has only what the list shows.
      const payments = (res.data.payments.length ? res.data.payments : [row]).filter((p) => freeOf(p) > 0);
      setLines(payments.map((p) => ({
        payment: p, amount: String(freeOf(p)), method: p.method === 'Online' ? 'online' : p.method === 'cash' ? 'cash' : 'transfer', account: ACCOUNTS.includes(p.method) ? p.method : '', reference: '', shiftId: '',
      })));
    }).catch((err) => { if (current) setError(errorText(err, 'The payments of this order could not be loaded.')); });
    return () => { current = false; };
  }, [row]);

  if (error) return <p role="alert" className="dx-alert-error">{error}</p>;
  if (lines?.length === 0) return <p role="status" className="text-ink">A refund of this payment is already on its way.</p>;
  if (!lines) return <div role="status" className="dx-skeleton h-40"><span className="sr-only">Loading payments…</span></div>;

  const many = lines.length > 1;
  const set = (i, change) => setLines(lines.map((line, n) => (n === i ? { ...line, ...change } : line)));
  const choose = (all) => { setWhole(all); setLines(lines.map((line) => ({ ...line, amount: all ? String(freeOf(line.payment)) : '' }))); };
  const total = toPaisa(lines.reduce((sum, line) => sum + Number(line.amount || 0), 0));
  const submit = (event) => {
    event.preventDefault();
    onRefund({
      reason,
      requestId,
      parts: lines.filter((line) => Number(line.amount) > 0).map((line) => ({
        paymentId: line.payment._id, amount: Number(line.amount), method: line.method,
        ...(line.method === 'online' ? {} : line.method === 'cash' ? line.shiftId && { shiftId: line.shiftId } : { account: line.account, reference: line.reference }),
      })),
    });
  };

  const online = lines.every((line) => line.method === 'online');
  const sum = (key) => toPaisa(lines.reduce((all, line) => all + Number(line.payment[key] || 0), 0));
  return (
    <form onSubmit={submit} className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-[22px] items-start">
      <div className="space-y-[22px] min-w-0">
      <p className="text-soft">{online ? 'The payment provider sends the money back, usually the next day. It counts as refunded once they did.' : 'This only records the refund. Give the money back yourself first.'}</p>
      <section aria-label="How much" className="dx-card p-5 md:p-[22px] space-y-4">
      <h3 className="dx-h3">How much?</h3>
      <div className="flex flex-wrap gap-2" role="group" aria-label="How much?">
        {[[true, `Everything, ${money(lines.reduce((all, line) => all + freeOf(line.payment), 0))}`], [false, 'A part']].map(([all, label]) => <button key={label} type="button" aria-pressed={whole === all} onClick={() => choose(all)} className="dx-chip">{label}</button>)}
      </div>
      {lines.map((line, i) => {
        const id = (name) => `refund-${name}-${i}`;
        const used = !many || Number(line.amount) > 0;
        return (
          <fieldset key={line.payment._id || i} className={`min-w-0 space-y-4 ${many ? 'rounded-2xl border border-line p-4' : ''}`}>
            {many && <legend className="px-2 text-sm font-bold text-ink">{accountName(line.payment.method)}, {money(freeOf(line.payment))} left</legend>}
            <div>
              <label htmlFor={id('amount')} className="dx-label">Amount (Rs.)</label>
              <input id={id('amount')} data-autofocus={i === 0 || undefined} type="number" min={many ? 0 : 0.01} step="0.01" max={freeOf(line.payment)} readOnly={whole} required={!many} value={line.amount} onChange={(e) => set(i, { amount: e.target.value })} className="dx-input" />
            </div>
            {used && (
              <div>
                <label htmlFor={id('method')} className="dx-label">Given back by</label>
                <select id={id('method')} value={line.method} onChange={(e) => set(i, { method: e.target.value })} className="dx-input">
                  {line.payment.method === 'Online' && <option value="online">The payment provider</option>}
                  <option value="transfer">Transfer</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
            )}
            {used && line.method === 'transfer' && (
              <>
                <div>
                  <label htmlFor={id('account')} className="dx-label">Sent from</label>
                  <select id={id('account')} required value={line.account} onChange={(e) => set(i, { account: e.target.value })} className="dx-input">
                    <option value="">Choose the account</option>
                    {ACCOUNTS.map((a) => <option key={a} value={a}>{accountName(a)}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={id('reference')} className="dx-label">Transfer number (optional)</label>
                  <input id={id('reference')} maxLength={200} value={line.reference} onChange={(e) => set(i, { reference: e.target.value })} className="dx-input" />
                </div>
              </>
            )}
            {used && line.method === 'cash' && (
              <div>
                <label htmlFor={id('drawer')} className="dx-label">From which drawer?</label>
                <select id={id('drawer')} required={!can('owner')} value={line.shiftId} onChange={(e) => set(i, { shiftId: e.target.value })} className="dx-input">
                  <option value="">{can('owner') ? 'My own drawer, or not from a drawer' : 'Choose an open drawer'}</option>
                  {drawers.map((d) => <option key={d._id} value={d._id}>{personName(d.cashier)}, opened {new Date(d.openedAt).toLocaleString()}</option>)}
                </select>
              </div>
            )}
          </fieldset>
        );
      })}
      <div>
        <label htmlFor="refund-reason" className="dx-label">Reason</label>
        <input id="refund-reason" required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="dx-input" />
      </div>
      </section>
      </div>
      <aside className="dx-card p-5 md:p-[22px] space-y-4 shadow-[0_10px_28px_rgba(107,66,26,0.09)] lg:sticky lg:top-4">
        <h3 className="dx-h3">Refund</h3>
        <Pairs rows={[['Paid', money(sum('amount'))], ['Refunded before', money(sum('refundedAmount'))], ['Give back', money(total), true]]} />
        <button type="submit" disabled={busy || total <= 0} className="dx-btn-primary dx-big">{busy ? 'Saving…' : online ? 'Ask for the refund' : many ? `Record refund of ${money(total)}` : 'Record refund'}</button>
      </aside>
    </form>
  );
};

export default RefundForm;
