import { useState, useEffect, useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import { AlertCircle } from 'lucide-react';
import api, { socket } from '../services/api';
import { spaced } from '../utils/spaced';
import { useAuth } from '../hooks/useAuth';
import Dialog from '../components/Dialog';
import Pager from '../components/Pager';
import RefundForm from '../components/RefundForm';
import PaymentAccounts from '../components/PaymentAccounts';
import { errorText, orderName, rupees, statusLabel } from '../utils/orderText';
import { accountName, leftOf } from '../utils/moneyText';

const TABS = [
  { id: 'pending', label: 'To check', empty: 'No transfers are waiting to be checked.' },
  { id: 'refund_due', label: 'Refunds due', empty: 'No cancelled orders are waiting for a refund.' },
  { id: 'all', label: 'All payments', empty: 'No payments recorded yet.' },
  { id: 'accounts', label: 'Accounts' },
];
const STATUS = {
  pending: ['To check', 'dx-badge-warning'], verified: ['Received', 'dx-badge-success'], rejected: ['Rejected', 'dx-badge-error'],
  partly_refunded: ['Partly refunded', 'dx-badge-info'], refunded: ['Refunded', 'dx-badge-info'],
};
const person = (p) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '');

const PaymentManagement = () => {
  const { can } = useAuth();
  const [tab, setTab] = useState('pending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(null); // { kind: 'verify' | 'reject' | 'cash' | 'refund', row }
  const [form, setForm] = useState({});
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (tab === 'accounts') return;
    const request = ++latest.current;
    try {
      const res = await api.get('/payments', { params: { page, limit: 20, ...(tab !== 'all' && { status: tab }) } });
      if (request !== latest.current) return;
      setData(res.data);
      setError('');
    } catch (err) {
      if (request === latest.current) setError(errorText(err, 'Payments could not be loaded.'));
    }
  }, [tab, page]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    const live = spaced(load);
    socket.on('orderUpdate', live);
    return () => { clearInterval(timer); live.stop(); socket.off('orderUpdate', live); };
  }, [load]);

  const choose = (id) => { if (id !== tab) { setTab(id); setPage(1); setData((d) => d && { ...d, payments: null }); } };

  const act = async (row, action, body, done) => {
    if (busy) return;
    setBusy(row.order._id);
    try {
      await api.post(`/payments/orders/${row.order._id}/${action}`, body);
      toast.success(done);
      setOpen(null);
    } catch (err) {
      toast.error(errorText(err, 'Could not save'));
    } finally {
      setBusy('');
      load();
    }
  };

  const start = (kind, row) => {
    setForm({ reason: '' });
    setOpen({ kind, row });
  };
  const submit = (event) => {
    event.preventDefault();
    const { kind, row } = open;
    const paymentId = row._id; // a split bill can have several
    if (kind === 'verify') act(row, 'verify', { paymentId }, `Payment for ${orderName(row.order)} recorded`);
    if (kind === 'cash') act(row, 'switch-to-cash', { paymentId }, `${orderName(row.order)} will be paid in cash`);
    if (kind === 'reject') act(row, 'reject', { paymentId, reason: form.reason }, 'The customer was told the payment was not found');
  };

  const current = TABS.find((t) => t.id === tab);
  const canRefund = (row) => can('payments.refund') && ['verified', 'partly_refunded'].includes(row.status) && leftOf(row) > 0;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Payments</h1>
        <p className="text-muted mt-2 text-sm">Check each transfer in your EasyPaisa, JazzCash or bank app before you confirm it here.</p>
      </header>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {TABS.filter((t) => t.id !== 'accounts' || can('settings.manage')).map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => choose(t.id)}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-bold border ${tab === t.id ? 'bg-gold/10 text-gold border-gold/30' : 'text-muted border-white/10 hover:text-soft-white'}`}
          >
            {t.label}{data?.counts?.[t.id] > 0 ? ` (${data.counts[t.id]})` : ''}
          </button>
        ))}
      </div>

      {tab === 'accounts' ? <PaymentAccounts /> : (
        <>
          {error && (
            <div className="dx-alert-error" role="alert">
              <AlertCircle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
              <p className="flex-1">{error}</p>
              <button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button>
            </div>
          )}
          {!data?.payments ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading payments…</span></div>) : (
            <div className="glass rounded-3xl border border-white/5 overflow-hidden">
              {data.payments.length === 0 && <p className="dx-empty">{current.empty}</p>}
              <ul className="divide-y divide-white/5">
                {data.payments.map((row) => {
                  const [label, badge] = STATUS[row.status] || [row.status, ''];
                  return (
                    <li key={row._id || row.order._id} className="p-4 sm:p-6 flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <p className="font-bold text-soft-white break-words">
                          {row.order?._id ? orderName(row.order) : 'Removed order'} · {row.customer} <span className={`dx-badge ${badge} ml-2`}>{label}</span>
                        </p>
                        <p className="text-sm text-muted break-words">
                          {accountName(row.method)}{row.amount < row.order?.totalPrice ? ` · part of ${rupees(row.order.totalPrice)}` : ''}{row.reference ? <> · reference <span className="text-soft-white font-semibold">{row.reference}</span></> : ''}{row.phone ? ` · ${row.phone}` : ''}
                        </p>
                        {row.order?.status && <p className="text-xs text-muted">Order {statusLabel(row.order.status).toLowerCase()} · placed {new Date(row.order.createdAt).toLocaleString()}</p>}
                        {row.paidAt && <p className="text-xs text-muted">Received {new Date(row.paidAt).toLocaleString()}{row.by ? ` · recorded by ${person(row.by)}` : ''}</p>}
                        {row.rejectionReason && <p className="text-xs text-error break-words">{row.rejectionReason}</p>}
                        {(row.refunds || []).map((r) => (
                          <p key={r._id} className="text-xs text-muted break-words">Refunded {rupees(r.amount)} by {accountName(r.account || r.method)} on {new Date(r.at).toLocaleString()}: {r.reason}</p>
                        ))}
                      </div>
                      <div className="flex flex-col items-end gap-3">
                        <p className="text-lg font-bold text-gold">{rupees(row.amount)}</p>
                        {row.refundedAmount > 0 && <p className="text-xs text-muted">{rupees(row.refundedAmount)} refunded</p>}
                        {row.order?._id && (
                          <div className="flex flex-wrap justify-end gap-2">
                            {row.status === 'pending' && can('payments.verify') && (
                              <>
                                <button type="button" disabled={Boolean(busy)} onClick={() => start('verify', row)} className="dx-btn-primary text-xs">Received</button>
                                <button type="button" disabled={Boolean(busy)} onClick={() => start('reject', row)} className="dx-btn-danger text-xs">Not found</button>
                                {row.order.status !== 'CANCELLED' && <button type="button" disabled={Boolean(busy)} onClick={() => start('cash', row)} className="dx-btn-ghost text-xs">Pay in cash</button>}
                              </>
                            )}
                            {canRefund(row) && <button type="button" disabled={Boolean(busy)} onClick={() => start('refund', row)} className="dx-btn-ghost text-xs">Refund</button>}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
            </div>
          )}
        </>
      )}

      {open && (
        <Dialog
          title={{ verify: 'Payment received?', reject: 'Payment not found', cash: 'Change to cash?', refund: 'Record a refund' }[open.kind] + ` ${orderName(open.row.order)}`}
          onClose={() => setOpen(null)}
        >
          {open.kind === 'refund' ? <RefundForm row={open.row} busy={Boolean(busy)} onRefund={(body) => act(open.row, 'refund', body, 'Refund recorded')} /> : (
          <form onSubmit={submit} className="space-y-4">
            {open.kind === 'verify' && (
              <p className="text-soft-white">Confirm only if {rupees(open.row.amount)} with reference <strong>{open.row.reference || '(none given)'}</strong> has arrived in your account.</p>
            )}
            {open.kind === 'cash' && <p className="text-soft-white">The customer will pay {rupees(open.row.amount)} in cash.</p>}
            {open.kind === 'reject' && (
              <div>
                <label htmlFor="payment-reason" className="dx-label">Reason (the customer sees this)</label>
                <input id="payment-reason" data-autofocus required minLength={3} maxLength={300} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="dx-input" />
              </div>
            )}
            <button type="submit" disabled={Boolean(busy)} className={`w-full ${open.kind === 'reject' ? 'dx-btn-danger' : 'dx-btn-primary'}`}>
              {busy ? 'Saving…' : { verify: 'Yes, it has arrived', reject: 'Reject this payment', cash: 'Change to cash' }[open.kind]}
            </button>
          </form>
          )}
        </Dialog>
      )}
    </div>
  );
};

export default PaymentManagement;
