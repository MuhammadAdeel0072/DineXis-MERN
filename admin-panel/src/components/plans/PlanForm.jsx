import { useState } from 'react';
import { Field, Notice } from '../ui';
import { DAYS, STATUS } from '../../utils/planText';

/** Change a meal plan. */
const PlanForm = ({ plan, busy, onSave }) => {
  const [form, setForm] = useState({
    duration: plan.duration, status: plan.status, mealsPerDay: plan.mealsPerDay ?? 1, deliveryTime: plan.deliveryTime || '', remainingDays: plan.remainingDays ?? 0,
    endDate: plan.endDate ? new Date(plan.endDate).toISOString().split('T')[0] : '', deliveryDays: plan.deliveryDays || [],
  });
  const [problem, setProblem] = useState('');
  const set = (change) => { setForm({ ...form, ...change }); setProblem(''); };
  const submit = (event) => {
    event.preventDefault();
    if (!form.deliveryDays.length) { setProblem('Choose at least one delivery day.'); return; }
    if (form.status === 'CANCELLED' && plan.status !== 'CANCELLED' && !window.confirm(`Cancel the meal plan of ${plan.customerName || 'this customer'}? This stops all future deliveries.`)) return;
    onSave({ ...form, mealsPerDay: Number(form.mealsPerDay), remainingDays: Number(form.remainingDays) });
  };
  const statuses = [...new Set([plan.status, 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED', 'EXPIRED'])];
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-3.5">
        <div><label htmlFor="plan-duration" className="dx-label">Plan</label><select id="plan-duration" data-autofocus value={form.duration} onChange={(e) => set({ duration: e.target.value })} className="dx-input">{['1 Week', '2 Weeks', '1 Month', '2 Months'].map((d) => <option key={d}>{d}</option>)}</select></div>
        <div><label htmlFor="plan-status" className="dx-label">Status</label><select id="plan-status" value={form.status} onChange={(e) => set({ status: e.target.value })} className="dx-input">{statuses.map((s) => <option key={s} value={s}>{STATUS[s]?.[0] || s}</option>)}</select></div>
        <Field label="Meals a day" type="number" min="1" max="5" step="1" required value={form.mealsPerDay} onChange={(e) => set({ mealsPerDay: e.target.value })} />
        <Field label="Delivery time" type="time" required value={form.deliveryTime} onChange={(e) => set({ deliveryTime: e.target.value })} />
        <Field label="Days left" type="number" min="0" step="1" required value={form.remainingDays} onChange={(e) => set({ remainingDays: e.target.value })} />
        <Field label="Ends on" type="date" value={form.endDate} onChange={(e) => set({ endDate: e.target.value })} />
      </div>
      <fieldset><legend className="dx-label">Delivery days</legend>
        <div className="flex flex-wrap gap-2">{DAYS.map((day) => { const on = form.deliveryDays.includes(day); return <button key={day} type="button" aria-pressed={on} aria-label={day} onClick={() => set({ deliveryDays: on ? form.deliveryDays.filter((d) => d !== day) : DAYS.filter((d) => d === day || form.deliveryDays.includes(d)) })} className="dx-chip">{day.slice(0, 3)}</button>; })}</div>
      </fieldset>
      {problem && <Notice kind="error">{problem}</Notice>}
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save changes'}</button>
    </form>
  );
};

export default PlanForm;
