import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { accountName, money, toPaisa } from '../utils/moneyText';
import { differs, leftToPay, restFor } from '../utils/billMath';

const emptyPart = (method) => ({ key: Math.random(), method, amount: '', tendered: '', reference: '', received: false });

/** One bill, several payments. onPay receives { parts: [...] }. */
const SplitPaymentForm = ({ bill, methods, busy, onPay }) => {
  const [parts, setParts] = useState(() => [emptyPart(methods[0]), emptyPart(methods[1] || methods[0])]);
  const set = (i, change) => setParts(parts.map((part, n) => (n === i ? { ...part, ...change } : part)));
  const last = parts.length - 1;
  const left = toPaisa(restFor(bill, parts, last) - Number(parts[last].amount || 0)); // what the last part is short of
  const cashUsed = parts.some((part) => part.method === 'cash');
  const next = methods.find((m) => m !== 'cash' || !cashUsed);

  const submit = (event) => {
    event.preventDefault();
    onPay({
      parts: parts.map(({ method, amount, tendered, reference, received }) => ({
        method, amount: Number(amount), ...(method === 'cash' ? { tendered: Number(tendered || amount) } : { reference: reference.trim(), received }),
      })),
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {differs(bill) && <p className="text-sm text-muted">Each part carries the tax of its own way to pay, so the last amount depends on the others.</p>}
      {parts.map((part, i) => {
        const id = (name) => `split-${name}-${i}`;
        const cash = part.method === 'cash';
        const rest = restFor(bill, parts, i);
        const change = toPaisa(Number(part.tendered) - Number(part.amount));
        return (
          <fieldset key={part.key} className="min-w-0 rounded-2xl border border-white/10 p-4 space-y-3">
            <legend className="px-2 text-sm font-bold text-soft-white">Payment {i + 1}</legend>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={id('method')} className="dx-label">Paid by</label>
                <select id={id('method')} value={part.method} onChange={(e) => set(i, { method: e.target.value })} className="dx-input">
                  {methods.filter((m) => m !== 'cash' || cash || !cashUsed).map((m) => <option key={m} value={m}>{accountName(m)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={id('amount')} className="dx-label">Amount (Rs.)</label>
                <input id={id('amount')} data-autofocus={i === 0 || undefined} type="number" min="0.01" step="0.01" max={leftToPay(bill, part.method).amount} required value={part.amount} onChange={(e) => set(i, { amount: e.target.value })} className="dx-input" />
              </div>
            </div>
            {left !== 0 && rest > 0 && <button type="button" onClick={() => set(i, { amount: String(rest) })} className="dx-btn-ghost text-xs">Use the rest, {money(rest)}</button>}
            {cash ? (
              <div>
                <label htmlFor={id('tendered')} className="dx-label">Cash from the guest (optional)</label>
                <input id={id('tendered')} type="number" min={part.amount || 0} step="any" value={part.tendered} onChange={(e) => set(i, { tendered: e.target.value })} className="dx-input" />
                {part.tendered !== '' && part.amount !== '' && change > 0 && <p role="status" className="mt-2 text-soft-white">Give back <strong>{money(change)}</strong></p>}
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor={id('reference')} className="dx-label">Payment reference</label>
                  <input id={id('reference')} required minLength={4} maxLength={200} value={part.reference} onChange={(e) => set(i, { reference: e.target.value })} className="dx-input" />
                </div>
                <label className="flex items-start gap-3 text-sm text-soft-white">
                  <input type="checkbox" checked={part.received} onChange={(e) => set(i, { received: e.target.checked })} className="w-5 h-5 shrink-0 accent-[#d4af37]" />
                  I have seen this arrive in our account. Leave this empty to check it later under Payments.
                </label>
              </>
            )}
            {parts.length > 2 && <button type="button" onClick={() => setParts(parts.filter((_, n) => n !== i))} className="dx-btn-ghost text-xs"><Trash2 className="w-4 h-4" aria-hidden="true" /> Remove payment {i + 1}</button>}
          </fieldset>
        );
      })}
      {next && parts.length < 10 && <button type="button" onClick={() => setParts([...parts, emptyPart(next)])} className="dx-btn-ghost w-full"><Plus className="w-4 h-4" aria-hidden="true" /> Add another payment</button>}
      <p role="status" className={`text-center font-bold ${left === 0 ? 'text-success' : 'text-error'}`}>{left === 0 ? 'The parts make up the bill.' : left > 0 ? `${money(left)} still to divide` : `${money(-left)} too much`}</p>
      <button type="submit" disabled={busy || left !== 0} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Record payments'}</button>
    </form>
  );
};

export default SplitPaymentForm;
