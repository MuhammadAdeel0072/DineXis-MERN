import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import api from '../../services/api';
import Dialog from '../Dialog';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { accountName, money } from '../../utils/moneyText';
import { Rows } from '../ui';
import { Field, LoadError, Loading, StockHead } from './parts';
import { newKey } from '../../utils/stockText';

const owedText = (owed) => (owed > 0 ? `You owe ${money(owed)}` : owed < 0 ? `Paid ${money(-owed)} ahead` : 'Nothing owed');

const SupplierForm = ({ supplier, busy, onSave }) => {
  const [form, setForm] = useState({ name: supplier?.name || '', phone: supplier?.phone || '', note: supplier?.note || '', owedBefore: supplier?.owedBefore || '' });
  const field = (key, label, props, hint) => <Field id={`supplier-${key}`} label={label} hint={hint}><input id={`supplier-${key}`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="dx-input" {...props} /></Field>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ ...form, owedBefore: Number(form.owedBefore) || 0 }); }} className="space-y-4">
      {field('name', 'Name', { required: true, minLength: 2, maxLength: 120, 'data-autofocus': true })}
      {field('phone', 'Phone (optional)', { type: 'tel', maxLength: 40 })}
      {field('note', 'Note (optional)', { maxLength: 300, placeholder: 'e.g. delivers on Mondays' })}
      {field('owedBefore', 'Owed from before (Rs., optional)', { type: 'number', min: 0, step: 0.01 }, 'What you owed when you started to record deliveries here.')}
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save supplier'}</button>
      {supplier && <button type="button" disabled={busy} onClick={() => onSave({ inUse: !supplier.inUse })} className="dx-btn-ghost w-full">{supplier.inUse ? 'We no longer buy here' : 'Buy here again'}</button>}
    </form>
  );
};

const PayForm = ({ supplier, busy, onSave }) => {
  const [form, setForm] = useState({ amount: supplier.owed > 0 ? String(supplier.owed) : '', paidFrom: '', reference: '' });
  const [requestId] = useState(newKey);
  const shift = useLoad('/shifts/current');
  const blocked = form.paidFrom === 'drawer' && shift.data && !shift.data.shift;
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ ...form, amount: Number(form.amount), requestId }); }} className="space-y-4">
      <p className="text-ink font-semibold">{owedText(supplier.owed)}</p>
      <Field id="pay-amount" label="Amount (Rs.)"><input id="pay-amount" data-autofocus type="number" min="0.01" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="dx-input" /></Field>
      {supplier.owed >= 0 && Number(form.amount) > supplier.owed && <p role="status" className="text-sm text-rust">This is {money(Number(form.amount) - supplier.owed)} more than you owe.</p>}
      <Field id="pay-from" label="Paid from"><select id="pay-from" required value={form.paidFrom} onChange={(e) => setForm({ ...form, paidFrom: e.target.value })} className="dx-input"><option value="">Choose</option>{['drawer', 'EasyPaisa', 'JazzCash', 'Bank', 'other_cash'].map((a) => <option key={a} value={a}>{accountName(a)}</option>)}</select></Field>
      {blocked && <p role="status" className="text-sm text-rust">Open your cash shift before you take money from the drawer. <Link to="/shifts" className="underline font-bold">Open a shift</Link></p>}
      <Field id="pay-reference" label="Bill or transfer number (optional)"><input id="pay-reference" maxLength={100} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="dx-input" /></Field>
      <button type="submit" disabled={busy || blocked} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save payment'}</button>
      <p className="text-[13px] text-soft">This is also recorded as an ingredient expense. Do not enter it under Expenses again.</p>
    </form>
  );
};

const Account = ({ supplier }) => {
  const { data, error, load } = useLoad(`/suppliers/${supplier._id}`);
  if (error) return <LoadError error={error} load={load} />;
  if (!data) return <Loading />;
  const entries = [...data.purchases.map((p) => ({ id: p._id, at: p.createdAt, text: `Delivery${p.billNumber ? `, bill ${p.billNumber}` : ''}`, amount: p.total, off: p.cancelledAt })),
    ...data.payments.map((p) => ({ id: p._id, at: p.date, text: `Paid from ${accountName(p.paidFrom).toLowerCase()}${p.reference ? `, ${p.reference}` : ''}`, amount: -p.amount, off: p.voidedAt }))]
    .sort((a, b) => new Date(b.at) - new Date(a.at));
  return (
    <div className="space-y-4">
      <p className="text-lg font-bold text-ink">{owedText(data.supplier.owed)}</p>
      {data.supplier.owedBefore > 0 && <p className="text-sm text-soft">Includes {money(data.supplier.owedBefore)} from before.</p>}
      {entries.length === 0 && <p className="dx-empty">No deliveries or payments yet.</p>}
      <ul className="divide-y divide-line">{entries.map((e) => <li key={e.id} className="py-3 flex justify-between gap-4 text-sm"><div className="min-w-0"><p className="text-ink break-words">{e.text}{e.off && <span className="dx-badge dx-badge-error ml-2">Cancelled</span>}</p><p className="text-[13px] text-soft">{new Date(e.at).toLocaleString()}</p></div><p className={`font-bold whitespace-nowrap ${e.off ? 'line-through text-soft' : e.amount < 0 ? 'text-ok' : 'text-ink'}`}>{money(e.amount)}</p></li>)}</ul>
      {(data.purchases.length === 50 || data.payments.length === 50) && <p className="text-[13px] text-soft">Only the last 50 deliveries and payments are listed.</p>}
    </div>
  );
};

/** Who we buy from and what we owe them. */
const Suppliers = () => {
  const { data, error, load } = useLoad('/suppliers', 'Suppliers could not be loaded.');
  const { busy, save } = useSave();
  const [chosen, setOpen] = useState(null);
  const [params, setParams] = useSearchParams();
  const suppliers = data?.suppliers || [];
  // "Pay now" after a delivery leads here.
  const payee = suppliers.find((s) => s._id === params.get('pay'));
  const open = chosen || (payee && { kind: 'pay', supplier: payee });
  const close = () => { setOpen(null); if (params.has('pay')) setParams({ tab: 'suppliers' }, { replace: true }); };
  const saved = () => { close(); load(); };
  const owing = suppliers.filter((s) => s.owed > 0);
  const owed = suppliers.reduce((sum, s) => sum + Math.max(s.owed, 0), 0);
  return (
    <>
      <StockHead tab="suppliers" title="Suppliers" note={data && (owing.length ? `You owe ${money(owed)} to ${owing.length} ${owing.length === 1 ? 'supplier' : 'suppliers'}` : 'You owe nothing')}
        actions={<button type="button" onClick={() => setOpen({ kind: 'form' })} className="dx-btn-primary"><Plus className="w-4 h-4" aria-hidden="true" />Add supplier</button>} />
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <Rows label="Suppliers" cols="minmax(9rem,1.2fr) 8.5rem minmax(7rem,1fr) 11rem 13rem" head={['Supplier', 'Phone', 'Note', 'You owe>', '']} empty="Add the people and shops you buy from."
          items={suppliers.map((s) => ({
            key: s._id, label: s.name, faded: !s.inUse,
            cells: [
              <span key="n"><strong>{s.name}</strong>{!s.inUse && <span className="dx-badge ml-2">No longer used</span>}</span>, s.phone, s.note && <span key="o" className="text-soft">{s.note}</span>,
              <span key="w" className={s.owed > 0 ? 'font-semibold text-rust' : 'text-soft'}>{owedText(s.owed)}</span>,
              <span key="b" className="flex flex-wrap items-center tabled:justify-end gap-x-3 gap-y-1"><button type="button" onClick={() => setOpen({ kind: 'account', supplier: s })} aria-label={`Account of ${s.name}`} className="dx-link">Account</button><button type="button" onClick={() => setOpen({ kind: 'form', supplier: s })} aria-label={`Change ${s.name}`} className="dx-link">Change</button><button type="button" onClick={() => setOpen({ kind: 'pay', supplier: s })} aria-label={`Pay ${s.name}`} className="dx-btn-ghost dx-small">Pay</button></span>,
            ],
          }))} />
      )}
      {open?.kind === 'form' && <Dialog title={open.supplier ? `Change ${open.supplier.name}` : 'Add a supplier'} onClose={close}><SupplierForm supplier={open.supplier} busy={busy} onSave={(body) => save(() => (open.supplier ? api.put(`/suppliers/${open.supplier._id}`, body) : api.post('/suppliers', body)), 'Supplier saved', saved)} /></Dialog>}
      {open?.kind === 'pay' && <Dialog title={`Pay ${open.supplier.name}`} onClose={close}><PayForm supplier={open.supplier} busy={busy} onSave={(body) => save(() => api.post(`/suppliers/${open.supplier._id}/payments`, body), 'Payment saved', saved)} /></Dialog>}
      {open?.kind === 'account' && <Dialog wide title={open.supplier.name} onClose={close}><Account supplier={open.supplier} /></Dialog>}
    </>
  );
};

export default Suppliers;
