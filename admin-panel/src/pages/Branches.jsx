import { useState } from 'react';
import { Plus } from 'lucide-react';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { Card } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { Field, LoadError, Loading } from '../components/stock/parts';
import { addDays, localToday } from '../utils/dayText';
import { money } from '../utils/moneyText';

const BranchForm = ({ branch, busy, onSave }) => {
  const [form, setForm] = useState({ name: branch?.name || '', address: branch?.address || '', phone: branch?.phone || '' });
  const input = (key, props) => <input id={`branch-${key}`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="dx-input" {...props} />;
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4">
      <Field id="branch-name" label="Name">{input('name', { required: true, maxLength: 60, 'data-autofocus': true })}</Field>
      <Field id="branch-address" label="Address" hint="Customers see it when they collect an order.">{input('address', { maxLength: 200 })}</Field>
      <Field id="branch-phone" label="Phone">{input('phone', { type: 'tel', maxLength: 40 })}</Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save branch'}</button>
      {branch && !branch.isMain && <button type="button" disabled={busy} onClick={() => onSave({ isActive: !branch.isActive })} className="dx-btn-ghost w-full">{branch.isActive ? 'Close this branch' : 'Open this branch again'}</button>}
    </form>
  );
};

const PauseForm = ({ busy, onSave }) => {
  const [reason, setReason] = useState('');
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave(reason); }} className="space-y-4">
      <p className="text-ink">Customers cannot place online orders here until you start them again. Tables and the counter go on.</p>
      <Field id="pause-reason" label="Reason (optional)" hint="Customers see this."><input id="pause-reason" maxLength={120} data-autofocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The kitchen is very busy" className="dx-input" /></Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Stop online orders'}</button>
    </form>
  );
};

const Compare = () => {
  const [range, setRange] = useState(() => ({ from: addDays(localToday(), -6), to: localToday() }));
  const { data, error, load } = useLoad(range.from && range.to ? `/branches/compare?startDate=${range.from}&endDate=${range.to}` : null, 'The comparison could not be loaded.');
  const set = (key) => (e) => setRange({ ...range, [key]: e.target.value });
  return (
    <Card title="Side by side" className="space-y-4" action={
      <div className="flex flex-wrap gap-3">
        <Field id="compare-from" label="From"><input id="compare-from" type="date" value={range.from} max={range.to} onChange={set('from')} className="dx-input" /></Field>
        <Field id="compare-to" label="To"><input id="compare-to" type="date" value={range.to} min={range.from} onChange={set('to')} className="dx-input" /></Field>
      </div>}>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <div className="dx-table-wrap"><table className="w-full">
          <thead><tr className="text-left">{['Branch', 'Sales', 'Orders', 'Average order', 'Refunds', 'Expenses', 'Left over'].map((h, i) => <th key={h} className={`py-3 px-4 ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{data.rows.map((row) => <tr key={row.branch._id} className="border-b"><th scope="row" className="py-3.5 px-4 text-left font-semibold">{row.branch.name}</th>{[money(row.net), row.orders, row.orders ? money(Math.round(row.net / row.orders)) : '–', money(row.refunds), money(row.expenses), <strong key="left">{money(row.net - row.expenses)}</strong>].map((v, i) => <td key={i} className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">{v}</td>)}</tr>)}</tbody>
        </table></div>
      )}
      <p className="dx-hint">Sales are after tax and refunds. Expenses include salaries. Stock is shared by all branches and is not split here.</p>
    </Card>
  );
};

/** Where we sell, and whether each branch takes online orders now. */
const Branches = () => {
  const { can } = useAuth();
  const owner = can('owner');
  const { data, error, load } = useLoad(owner ? '/branches/all' : '/branches/mine', 'The branches could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null); // { branch }, { pause: branch } or {}
  const saved = () => { setOpen(null); load(); };
  const setOrdering = (branch, isPaused, reason) => save(() => api.post(`/branches/${branch._id}/ordering`, { isPaused, reason }), isPaused ? 'Online orders stopped' : 'Online orders started', saved);
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Branches" actions={owner && <button type="button" onClick={() => setOpen({ edit: true })} className="dx-btn-primary"><Plus className="w-4 h-4" aria-hidden="true" />Add branch</button>}>
        {owner ? 'Each branch has its own orders, tables, drawers and staff. The menu, prices, stock and daily closing are shared.' : 'Stop online orders for a while, for example when the kitchen is full.'}
      </PageTitle>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <ul className="grid md:grid-cols-2 gap-5 items-start">
          {data.branches.map((branch) => (
            <li key={branch._id} aria-label={branch.name} className="dx-card p-5 md:p-[22px] space-y-3">
              <h2 className="dx-h3">{branch.name}</h2>
              {(branch.address || branch.phone) && <p className="text-soft text-[15px]">{[branch.address, branch.phone].filter(Boolean).join(' · ')}</p>}
              <p><span className={`dx-badge ${!branch.isActive ? 'dx-badge-error' : branch.isPaused ? 'dx-badge-warning' : 'dx-badge-success'}`}>{!branch.isActive ? 'Closed' : branch.isPaused ? 'Online orders stopped' : 'Taking online orders'}</span></p>
              {branch.isPaused && branch.pauseReason && <p className="text-sm">Customers read: {branch.pauseReason}</p>}
              <div className="flex flex-wrap gap-2.5">
                {branch.isActive && <button type="button" disabled={busy} onClick={() => (branch.isPaused ? setOrdering(branch, false) : setOpen({ pause: branch }))} aria-label={`${branch.isPaused ? 'Start' : 'Stop'} online orders at ${branch.name}`} className={branch.isPaused ? 'dx-btn-primary' : 'dx-btn-danger'}>{branch.isPaused ? 'Start online orders' : 'Stop online orders'}</button>}
                {owner && <button type="button" onClick={() => setOpen({ edit: true, branch })} aria-label={`Change ${branch.name}`} className="dx-btn-ghost">Change</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {owner && data?.branches.length > 1 && <Compare />}
      {open?.edit && <Dialog title={open.branch ? `Change ${open.branch.name}` : 'Add a branch'} onClose={() => setOpen(null)}><BranchForm branch={open.branch} busy={busy} onSave={(body) => save(() => (open.branch ? api.put(`/branches/${open.branch._id}`, body) : api.post('/branches', body)), 'Branch saved', saved)} /></Dialog>}
      {open?.pause && <Dialog title={`Stop online orders at ${open.pause.name}`} onClose={() => setOpen(null)}><PauseForm busy={busy} onSave={(reason) => setOrdering(open.pause, true, reason)} /></Dialog>}
    </div>
  );
};

export default Branches;
