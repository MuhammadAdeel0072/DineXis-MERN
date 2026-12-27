import { useState } from 'react';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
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
      <p className="text-soft-white">Customers cannot place online orders here until you start them again. Tables and the counter go on.</p>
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
    <section aria-labelledby="compare" className="glass rounded-3xl border border-white/5 p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="compare" className="font-bold text-soft-white text-lg">Side by side</h2>
        <div className="flex flex-wrap gap-3">
          <Field id="compare-from" label="From"><input id="compare-from" type="date" value={range.from} max={range.to} onChange={set('from')} className="dx-input" /></Field>
          <Field id="compare-to" label="To"><input id="compare-to" type="date" value={range.to} min={range.from} onChange={set('to')} className="dx-input" /></Field>
        </div>
      </div>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <div className="dx-table-wrap"><table className="w-full text-sm">
          <thead><tr className="text-left text-muted border-b border-white/10">{['Branch', 'Orders', 'Sales', 'Refunds', 'Expenses'].map((h, i) => <th key={h} className={`py-3 pr-4 font-semibold ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{data.rows.map((row) => <tr key={row.branch._id} className="border-b border-white/5 text-soft-white"><th scope="row" className="py-3 pr-4 text-left">{row.branch.name}</th>{[row.orders, money(row.net), money(row.refunds), money(row.expenses)].map((v, i) => <td key={i} className="py-3 pr-4 text-right tabular-nums whitespace-nowrap">{v}</td>)}</tr>)}</tbody>
        </table></div>
      )}
      <p className="text-xs text-muted">Sales are after tax and refunds. Expenses include salaries. Stock is shared by all branches and is not split here.</p>
    </section>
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
    <div className="space-y-6">
      <PageTitle title="Branches" actions={owner && <button type="button" onClick={() => setOpen({ edit: true })} className="dx-btn-primary">Add branch</button>}>
        {owner ? 'Each branch has its own orders, tables, drawers and staff. The menu, prices, stock and daily closing are shared.' : 'Stop online orders for a while, for example when the kitchen is full.'}
      </PageTitle>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <ul className="glass rounded-3xl border border-white/5 divide-y divide-white/5">
          {data.branches.map((branch) => (
            <li key={branch._id} aria-label={branch.name} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1 basis-60 space-y-1">
                <p className="font-bold text-soft-white break-words">{branch.name} <span className={`dx-badge ml-2 ${!branch.isActive || branch.isPaused ? 'dx-badge-error' : 'dx-badge-success'}`}>{!branch.isActive ? 'Closed' : branch.isPaused ? 'Online orders stopped' : 'Taking online orders'}</span></p>
                {(branch.address || branch.phone) && <p className="text-sm text-muted break-words">{[branch.address, branch.phone].filter(Boolean).join(', ')}</p>}
                {branch.isPaused && branch.pauseReason && <p className="text-sm text-soft-white break-words">Customers read: {branch.pauseReason}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {branch.isActive && <button type="button" disabled={busy} onClick={() => (branch.isPaused ? setOrdering(branch, false) : setOpen({ pause: branch }))} aria-label={`${branch.isPaused ? 'Start' : 'Stop'} online orders at ${branch.name}`} className={branch.isPaused ? 'dx-btn-primary text-xs' : 'dx-btn-ghost text-xs'}>{branch.isPaused ? 'Start online orders' : 'Stop online orders'}</button>}
                {owner && <button type="button" onClick={() => setOpen({ edit: true, branch })} aria-label={`Change ${branch.name}`} className="dx-btn-ghost text-xs">Change</button>}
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
