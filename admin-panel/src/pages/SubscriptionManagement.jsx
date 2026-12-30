import { useEffect, useState } from 'react';
import api, { socket } from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import ReasonForm from '../components/ReasonForm';
import PlanForm from '../components/plans/PlanForm';
import { Card, Chips, LoadError, Pairs, Rows } from '../components/ui';
import { Loading, SearchBox } from '../components/stock/parts';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { money } from '../utils/moneyText';
import { clockText, DAYS, isEnding, nextDelivery, PAYMENT, STATUS } from '../utils/planText';

const FILTERS = [
  ['active', 'Active', (p) => p.status === 'ACTIVE'], ['paused', 'Paused', (p) => p.status === 'PAUSED'], ['ending', 'Ending soon', isEnding],
  ['waiting', 'Waiting for payment', (p) => p.status === 'PENDING' || (p.paymentStatus !== 'PAID' && ['ACTIVE', 'PAUSED'].includes(p.status))],
  ['ended', 'Ended', (p) => ['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(p.status)], ['all', 'All', () => true],
];
const isWide = () => window.matchMedia('(min-width: 1280px)').matches;
const nameOf = (plan) => plan.customerName || 'Customer';
const Badge = ({ of: [text, tone] = ['Unknown', ''] }) => <span className={`dx-badge ${tone}`}>{text}</span>;

const PlanDetails = ({ plan, busy, onStatus, onEdit, onCancel }) => (
  <div className="space-y-4">
    <Badge of={STATUS[plan.status]} />
    <Pairs rows={[
      ['Days', DAYS.filter((d) => plan.deliveryDays?.includes(d)).map((d) => d.slice(0, 3)).join(', ') || 'None'], ['Time', clockText(plan.deliveryTime)], ['Meals a day', plan.mealsPerDay],
      plan.endDate && ['Ends on', new Date(plan.endDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })], plan.totalPrice > 0 && ['Total', money(plan.totalPrice)],
      plan.phone && ['Phone', <a key="p" href={`tel:${plan.phone}`} className="text-rust underline underline-offset-4">{plan.phone}</a>], plan.address && ['Address', plan.address],
    ]} />
    {plan.historyLogs?.length > 0 && (
      <details className="text-sm"><summary className="min-h-11 flex items-center font-semibold cursor-pointer text-rust">What happened</summary>
        <ul className="divide-y divide-line">{[...plan.historyLogs].reverse().map((log, i) => <li key={i} className="py-2.5"><p className="dx-break">{log.note || log.action}</p><p className="text-[13px] text-soft">{new Date(log.date).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{log.performedBy ? `, by ${log.performedBy.toLowerCase()}` : ''}</p></li>)}</ul></details>
    )}
    <div className="flex flex-wrap gap-2">
      {plan.status === 'ACTIVE' && <button type="button" disabled={busy} onClick={() => onStatus('pause')} className="dx-btn-ghost dx-small">Pause</button>}
      {plan.status === 'PAUSED' && <button type="button" disabled={busy} onClick={() => onStatus('resume')} className="dx-btn-primary dx-small">Resume</button>}
      <button type="button" onClick={onEdit} className="dx-btn-ghost dx-small">Change</button>
      {['ACTIVE', 'PAUSED', 'PENDING'].includes(plan.status) && <button type="button" disabled={busy} onClick={onCancel} className="dx-btn-danger dx-small">Cancel plan</button>}
    </div>
  </div>
);

/** Customers who get meals on fixed days. */
const SubscriptionManagement = () => {
  const { data, error, load } = useLoad('/subscriptions/admin/all', 'Meal plans could not be loaded.');
  const { busy, save } = useSave();
  const [show, setShow] = useState('active');
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState(null);
  const [open, setOpen] = useState(null); // 'details' | 'edit' | 'cancel'
  useEffect(() => {
    const events = ['subscription_updated', 'subscription_created'];
    events.forEach((e) => socket.on(e, load));
    return () => events.forEach((e) => socket.off(e, load));
  }, [load]);

  const plans = Array.isArray(data) ? data : [];
  const count = (id) => plans.filter(FILTERS.find(([key]) => key === id)[2]).length;
  const words = search.trim().toLowerCase();
  const shown = plans.filter(FILTERS.find(([key]) => key === show)[2]).filter((p) => `${p.customerName || ''} ${p.phone || ''} ${p.email || ''}`.toLowerCase().includes(words));
  const plan = plans.find((p) => p._id === chosen) || shown[0];
  const close = () => setOpen(null);
  const saved = () => { setOpen((now) => (now === open ? null : now)); load(); }; // not a window opened while this was being saved
  const setStatus = (action) => {
    if (action === 'pause' && !window.confirm(`Pause the meal plan of ${nameOf(plan)}? Deliveries stop until you resume it.`)) return;
    save(() => api.put(`/subscriptions/${plan._id}/${action}`, {}), action === 'pause' ? 'Plan paused' : 'Plan resumed', saved);
  };
  const details = plan && <PlanDetails plan={plan} busy={busy} onStatus={setStatus} onEdit={() => setOpen('edit')} onCancel={() => setOpen('cancel')} />;

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Meal plans">{data && `${count('active')} active · ${count('paused')} paused · ${count('ending')} end soon`}</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {!data ? !error && <Loading /> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Chips label="Which plans" options={FILTERS.map(([id, text]) => [id, `${text} ${count(id)}`])} value={show} onChange={(id) => { setShow(id); setChosen(null); }} className="max-md:w-[calc(100%+2.5rem)]" />
            <SearchBox label="Name, phone or email" value={search} onChange={setSearch} />
          </div>
          <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
            <Rows fit="s" label="Meal plans" cols="minmax(7rem,1fr) 5rem 9.5rem 5rem 5.5rem 5rem" head={['Customer', 'Plan', 'Next delivery', 'Days left>', 'Payment', '']}
              empty={plans.length ? 'No plans match.' : 'When customers buy a meal plan, it is listed here.'}
              items={shown.map((p) => ({
                key: p._id, label: nameOf(p),
                cells: [
                  <strong key="n">{nameOf(p)}</strong>, p.duration, <span key="d" className="text-soft">{nextDelivery(p)}</span>, <span key="l" className={isEnding(p) ? 'font-semibold text-rust' : ''}>{p.remainingDays}</span>, <Badge key="s" of={PAYMENT[p.paymentStatus]} />,
                  <button key="b" type="button" aria-label={`Open the plan of ${nameOf(p)}`} onClick={() => { setChosen(p._id); if (!isWide()) setOpen('details'); }} className="dx-btn-ghost dx-small">Open</button>,
                ],
              }))} />
            {plan && <Card title={nameOf(plan)} className="max-xl:hidden">{details}</Card>}
          </div>
        </>
      )}
      {open === 'details' && plan && <Dialog title={nameOf(plan)} onClose={close}>{details}</Dialog>}
      {open === 'edit' && <Dialog wide title={`Plan of ${nameOf(plan)}`} onClose={close}><PlanForm plan={plan} busy={busy} onSave={(body) => save(() => api.put(`/subscriptions/admin/${plan._id}`, body), 'Plan saved', saved)} /></Dialog>}
      {open === 'cancel' && <Dialog title={`Cancel the plan of ${nameOf(plan)}?`} onClose={close}><ReasonForm action="Cancel the plan" busy={busy} onSubmit={({ reason }) => save(() => api.put(`/subscriptions/${plan._id}/cancel`, { reason }), 'Plan cancelled', saved)}><p className="text-sm text-soft">This stops all future deliveries.</p></ReasonForm></Dialog>}
    </div>
  );
};

export default SubscriptionManagement;
