import { useState, useEffect, useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import api, { socket } from '../services/api';
import { spaced } from '../utils/spaced';
import { useAuth } from '../hooks/useAuth';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { Card, Chips, Item, LoadError, Pairs, Rows } from '../components/ui';
import Pager from '../components/Pager';
import RefundForm from '../components/RefundForm';
import PaymentAccounts from '../components/PaymentAccounts';
import { mayOpen } from '../utils/pageAccess';
import { errorText, minutesSince, orderName, orderPath, rupees, statusLabel } from '../utils/orderText';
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
const dateText = (time) => new Date(time).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
const since = (time) => { if (!time) return ''; const m = minutesSince(time); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : dateText(time); };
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
  const [accounts, setAccounts] = useState(null);
  useEffect(() => {
    if (tab !== 'pending') return;
    api.get('/payments/config').then(({ data: c }) => setAccounts([['EasyPaisa', c.easypaisaNumber], ['JazzCash', c.jazzcashNumber], ['Bank', c.bankAccount && `${c.bankName}, ending ${c.bankAccount.slice(-4)}`]].filter(([, value]) => value))).catch(() => {});
  }, [tab]);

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
    <div className="space-y-[22px]">
      <PageTitle title="Payments">Check each transfer in your payment app before you confirm it here.</PageTitle>
      <Chips label="Show" options={TABS.filter((t) => t.id !== 'accounts' || can('settings.manage')).map((t) => [t.id, `${t.label}${data?.counts?.[t.id] > 0 ? ` ${data.counts[t.id]}` : ''}`])} value={tab} onChange={choose} />

      {tab === 'accounts' ? <PaymentAccounts /> : (
        <>
          {error && <LoadError message={error} onRetry={load} />}
          {!data?.payments ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading payments…</span></div>) : (
            <Rows fit="l" label="Payments" empty={current.empty} cols="90px minmax(0,1.2fr) 110px minmax(0,1.2fr) 110px 100px 235px" head={['Order', 'Customer', 'Way', 'Reference', 'Amount>', tab === 'pending' ? 'Waiting' : 'Status', '']}
              items={data.payments.map((row) => {
                const [label, badge] = STATUS[row.status] || [row.status, ''];
                const reads = mayOpen(can, '/orders') && row.order?.orderNumber;
                return {
                  key: row._id || row.order._id,
                  cells: [
                    reads ? <Link key="o" to={orderPath(row.order)} className="inline-flex items-center min-h-11 font-bold hover:underline underline-offset-4">{orderName(row.order)}</Link> : <strong key="o">{row.order?._id ? orderName(row.order) : 'Removed order'}</strong>,
                    <>{row.customer}{row.phone && <span className="block text-sm text-soft">{row.phone}</span>}</>,
                    accountName(row.method), row.reference,
                    <><strong className="whitespace-nowrap">{rupees(row.amount)}</strong>{row.amount < row.order?.totalPrice && <span className="block text-[13px] text-soft">part of {rupees(row.order.totalPrice)}</span>}{row.refundedAmount > 0 && <span className="block text-[13px] text-soft">{rupees(row.refundedAmount)} refunded</span>}</>,
                    tab === 'pending' ? <span className="text-soft">{since(row.order?.createdAt)}</span> : <span className={`dx-badge ${badge}`}>{label}</span>,
                    row.order?._id && (row.status === 'pending' ? can('payments.verify') : canRefund(row)) && <>
                      {row.status === 'pending' && can('payments.verify') && <>
                        <button type="button" disabled={Boolean(busy)} onClick={() => start('verify', row)} className="dx-btn-ghost dx-small">Received</button>
                        <button type="button" disabled={Boolean(busy)} onClick={() => start('reject', row)} className="dx-btn-ghost dx-small">Not found</button>
                        {row.order.status !== 'CANCELLED' && <button type="button" disabled={Boolean(busy)} onClick={() => start('cash', row)} className="dx-link !text-sm px-2">Pay in cash</button>}
                      </>}
                      {canRefund(row) && <button type="button" disabled={Boolean(busy)} onClick={() => start('refund', row)} className="dx-btn-ghost dx-small">Refund</button>}
                    </>,
                  ],
                  foot: tab === 'pending' ? null : <>
                    <p>{[row.paidAt && `Received ${dateText(row.paidAt)}${row.by ? `, recorded by ${person(row.by)}` : ''}`, row.order?.status && `Order ${statusLabel(row.order.status).toLowerCase()}`].filter(Boolean).join(' · ')}</p>
                    {row.rejectionReason && <p className="text-danger">{row.rejectionReason}</p>}
                    {(row.refunds || []).map((r) => <p key={r._id}>Refunded {rupees(r.amount)} by {accountName(r.account || r.method)} on {dateText(r.at)}: {r.reason}</p>)}
                  </>,
                };
              })}>
              {data.pages > 1 && <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />}
            </Rows>
          )}
          {tab === 'pending' && data?.payments && (
            <div className="grid lg:grid-cols-2 gap-[22px] items-start">
              <Card title="Refund due" action={data.counts?.refund_due > 0 && <button type="button" onClick={() => choose('refund_due')} className="dx-btn-ghost dx-small">See refunds</button>}>
                {data.counts?.refund_due > 0 ? <Item icon={RotateCcw} tone="warning" title={`${data.counts.refund_due} cancelled ${data.counts.refund_due === 1 ? 'order was' : 'orders were'} paid`} className="!py-0">Give the money back, then record it.</Item> : <p className="text-[15px] text-soft">Nobody is waiting for money back.</p>}
              </Card>
              <Card title="Where customers send money" action={can('settings.manage') && <button type="button" onClick={() => choose('accounts')} className="dx-btn-ghost dx-small">Change accounts</button>}>
                {accounts && !accounts.length ? <p className="text-[15px] text-soft">No accounts yet, so customers can only pay in cash.</p> : <Pairs rows={accounts || []} />}
              </Card>
            </div>
          )}
        </>
      )}

      {open && (
        <Dialog
          page={open.kind === 'refund'}
          title={{ verify: 'Payment received?', reject: 'Payment not found', cash: 'Change to cash?', refund: 'Refund for' }[open.kind] + ` ${orderName(open.row.order)}`}
          onClose={() => setOpen(null)}
        >
          {open.kind === 'refund' ? <RefundForm row={open.row} busy={Boolean(busy)} onRefund={(body) => act(open.row, 'refund', body, 'Refund recorded')} /> : (
          <form onSubmit={submit} className="space-y-4">
            {open.kind === 'verify' && (
              <p className="text-ink">Confirm only if {rupees(open.row.amount)} with reference <strong>{open.row.reference || '(none given)'}</strong> has arrived in your account.</p>
            )}
            {open.kind === 'cash' && <p className="text-ink">The customer will pay {rupees(open.row.amount)} in cash.</p>}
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
