import { useState } from 'react';
import api from '../services/api';
import { Plus } from 'lucide-react';
import PageTitle from '../components/PageTitle';
import { Pairs } from '../components/ui';
import Dialog from '../components/Dialog';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { useBranches } from '../hooks/useBranches';
import { Field, LoadError, Loading } from '../components/stock/parts';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const figure = (text) => (text === '' ? null : Number(text));

const ZoneForm = ({ zone, branches, busy, onSave, onRemove }) => {
  const [form, setForm] = useState({
    name: zone?.name || '', areas: zone?.areas.join('\n') || '', fee: zone?.fee ?? '', minOrder: zone?.minOrder || '', freeAbove: zone?.freeAbove ?? '',
    branchId: zone?.branchId || 'main', days: zone?.days || [], from: zone?.from || '', to: zone?.to || '',
  });
  const [removing, setRemoving] = useState(false);
  const set = (change) => setForm({ ...form, ...change });
  const input = (key, props) => <input id={`zone-${key}`} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} className="dx-input" {...props} />;
  const rupees = { type: 'number', min: 0, step: 1, inputMode: 'numeric' };
  const submit = (event) => {
    event.preventDefault();
    onSave({ ...form, areas: form.areas.split('\n').map((area) => area.trim()).filter(Boolean), fee: figure(form.fee), minOrder: figure(form.minOrder) || 0, freeAbove: figure(form.freeAbove) });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field id="zone-name" label="Name of the zone">{input('name', { required: true, maxLength: 60, placeholder: 'e.g. Near the restaurant', 'data-autofocus': true })}</Field>
      <Field id="zone-areas" label="Areas, one on each line" hint="Customers choose from these names.">
        <textarea id="zone-areas" required rows={4} value={form.areas} onChange={(e) => set({ areas: e.target.value })} className="dx-input" />
      </Field>
      {branches.length > 1 && <Field id="zone-branch" label="Branch that cooks and delivers"><select id="zone-branch" value={form.branchId} onChange={(e) => set({ branchId: e.target.value })} className="dx-input">{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</select></Field>}
      <div className="grid sm:grid-cols-3 gap-4">
        <Field id="zone-fee" label="Delivery fee (Rs)">{input('fee', { ...rupees, required: true })}</Field>
        <Field id="zone-minOrder" label="Smallest order (Rs)" hint="Food only. Empty: none.">{input('minOrder', rupees)}</Field>
        <Field id="zone-freeAbove" label="Free above (Rs)" hint="Empty: never free.">{input('freeAbove', { ...rupees, min: 1 })}</Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field id="zone-from" label="Deliver from">{input('from', { type: 'time', required: Boolean(form.to) })}</Field>
        <Field id="zone-to" label="Until">{input('to', { type: 'time', required: Boolean(form.from) })}</Field>
      </div>
      <p className="text-xs text-soft">Leave both empty for the whole day. An end before the start means after midnight.</p>
      <fieldset><legend className="dx-label">Days (none means every day)</legend>
        <div className="flex flex-wrap gap-x-4">{DAYS.map((day, i) => <label key={day} className="flex items-center gap-2 min-h-[44px] text-ink"><input type="checkbox" checked={form.days.includes(i)} onChange={() => set({ days: form.days.includes(i) ? form.days.filter((d) => d !== i) : [...form.days, i] })} className="w-5 h-5" />{day}</label>)}</div>
      </fieldset>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save zone'}</button>
      {zone && (removing
        ? <div role="alert" className="space-y-3"><p className="text-sm text-ink">Remove {zone.name}? Customers there can no longer order a delivery. Past orders keep their fee.</p><div className="flex gap-3"><button type="button" onClick={() => setRemoving(false)} className="dx-btn-ghost flex-1">Keep</button><button type="button" disabled={busy} onClick={onRemove} className="dx-btn-danger flex-1">Yes, remove</button></div></div>
        : <button type="button" onClick={() => setRemoving(true)} className="dx-btn-ghost w-full">Remove zone</button>)}
    </form>
  );
};

const rupeesOf = (n) => `Rs. ${Number(n).toLocaleString()}`;

/** Where we deliver and what it costs. The owner decides; managers can pause. */
const DeliveryAreas = () => {
  const { can } = useAuth();
  const owner = can('owner');
  const { data, error, load } = useLoad('/zones/all', 'Delivery areas could not be loaded.');
  const { busy, save } = useSave();
  const { branches, several, nameOf } = useBranches();
  const [open, setOpen] = useState(null);
  const saved = () => { setOpen(null); load(); };
  const zones = data?.zones || [];
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Delivery areas" actions={owner && <button type="button" onClick={() => setOpen({})} className="dx-btn-primary"><Plus className="w-5 h-5" aria-hidden="true" />Add zone</button>}>{zones.length ? 'Customers can only order to areas listed here.' : 'Where you deliver, and what it costs.'}</PageTitle>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : zones.length === 0 ? (
        <div className="dx-empty dx-card space-y-2">
          <p className="text-ink font-bold">No zones yet</p>
          <p>Every delivery costs the one fee from Settings. After you add the first zone, customers can only order to the areas you list.</p>
        </div>
      ) : (
        <ul className="grid md:grid-cols-2 min-[1360px]:grid-cols-3 gap-4">
          {zones.map((zone) => (
            <li key={zone._id} aria-label={zone.name} className="dx-card p-[18px] flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="dx-h3 dx-break">{zone.name}</h2><span className={`dx-badge ${zone.isOpen ? 'dx-badge-success' : 'dx-badge-error'}`}>{zone.isOpen ? 'Delivering' : zone.isActive ? 'Outside its hours' : 'Paused'}</span></div>
              <p className="text-[15px] text-soft dx-break">{zone.areas.join(', ')}</p>
              <Pairs rows={[['Delivery fee', rupeesOf(zone.fee)], ['Smallest order', zone.minOrder > 0 ? rupeesOf(zone.minOrder) : 'None'], ['Free above', zone.freeAbove ? rupeesOf(zone.freeAbove) : 'Never'], zone.hours && ['Hours', zone.hours], several && ['Branch', nameOf(zone.branchId)]]} />
              <div className="flex flex-wrap gap-2 mt-auto pt-1">
                {owner && <button type="button" aria-label={`Change ${zone.name}`} onClick={() => setOpen(zone)} className="dx-btn-ghost dx-small">Change</button>}
                <button type="button" disabled={busy} aria-label={`${zone.isActive ? 'Pause' : 'Resume'} ${zone.name}`} onClick={() => save(() => api.patch(`/zones/${zone._id}/active`, { isActive: !zone.isActive }), zone.isActive ? 'Paused' : 'Delivering again', load)} className="dx-link px-3">{zone.isActive ? 'Pause' : 'Resume'}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <Dialog wide title={open._id ? `Change ${open.name}` : 'Add a zone'} onClose={() => setOpen(null)}>
          <ZoneForm zone={open._id ? open : null} branches={branches} busy={busy} onSave={(body) => save(() => (open._id ? api.put(`/zones/${open._id}`, body) : api.post('/zones', body)), 'Zone saved', saved)} onRemove={() => save(() => api.delete(`/zones/${open._id}`), 'Zone removed', saved)} />
        </Dialog>
      )}
    </div>
  );
};

export default DeliveryAreas;
