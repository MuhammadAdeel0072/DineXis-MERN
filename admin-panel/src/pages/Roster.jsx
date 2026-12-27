import { useState } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import WeekPicker from '../components/WeekPicker';
import LeaveList from '../components/LeaveList';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { Field, LoadError, Loading } from '../components/stock/parts';
import { addDays, localToday, mondayOf } from '../utils/dayText';
import { dayName } from '../utils/moneyText';

const ShiftForm = ({ staff, day, shift, busy, onSave, onRemove }) => {
  const [form, setForm] = useState({ day, from: shift?.from || '', to: shift?.to || '', note: shift?.note || '' });
  const input = (key, props) => <input id={`shift-${key}`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="dx-input" {...props} />;
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave({ ...form, staffId: staff._id }); }} className="space-y-4">
      <Field id="shift-day" label="Day">{input('day', { type: 'date', required: true })}</Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="shift-from" label="Starts">{input('from', { type: 'time', required: true, 'data-autofocus': true })}</Field>
        <Field id="shift-to" label="Ends">{input('to', { type: 'time', required: true })}</Field>
      </div>
      <p className="text-xs text-muted">An end before the start means after midnight.</p>
      <Field id="shift-note" label="Note (optional)">{input('note', { maxLength: 200, placeholder: 'e.g. grill station' })}</Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save shift'}</button>
      {shift && <button type="button" disabled={busy} onClick={onRemove} className="dx-btn-ghost w-full">Remove shift</button>}
    </form>
  );
};

const CopyForm = ({ monday, busy, onSave }) => {
  const [from, setFrom] = useState(addDays(monday, -7));
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave({ from: mondayOf(from), to: monday }); }} className="space-y-4">
      <Field id="copy-from" label="Copy the week of" hint="Any day of that week."><input id="copy-from" type="date" required data-autofocus value={from} onChange={(e) => setFrom(e.target.value)} className="dx-input" /></Field>
      <p className="text-sm text-soft-white">Its shifts are added to the week of {dayName(monday)}. Shifts that clash or fall on leave are left out and listed for you.</p>
      <button type="submit" disabled={busy || !from} className="dx-btn-primary w-full">{busy ? 'Copying…' : 'Copy shifts'}</button>
    </form>
  );
};

const Week = () => {
  const [monday, setMonday] = useState(() => mondayOf(localToday()));
  const { data, error, load } = useLoad(`/work/roster?from=${monday}&to=${addDays(monday, 6)}`, 'The roster could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null); // { staff, day, shift } or { copy: true }
  const [skipped, setSkipped] = useState([]);
  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(monday, n));
  const saved = () => { setOpen(null); load(); };
  const drafts = data?.shifts.filter((s) => !s.publishedAt).length || 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <WeekPicker monday={monday} onChange={(day) => { setSkipped([]); setMonday(day); }} />
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => setOpen({ copy: true })} className="dx-btn-ghost">Copy a week</button>
          <button type="button" disabled={busy || !drafts} onClick={() => save(() => api.post('/work/roster/publish', { from: monday, to: addDays(monday, 6) }), 'Published. Staff see these shifts now.', load)} className="dx-btn-primary">{drafts ? `Publish ${drafts} ${drafts === 1 ? 'shift' : 'shifts'}` : 'All published'}</button>
        </div>
      </div>
      {skipped.length > 0 && <div role="status" className="px-5 py-4 rounded-2xl border border-gold/30 bg-gold/10 text-sm text-soft-white"><p className="font-bold">Not copied:</p><ul>{skipped.map((line) => <li key={line}>{line}</li>)}</ul></div>}
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : data.staff.length === 0 ? <p className="dx-empty">Add staff first, then plan their shifts here.</p> : (
        <ul className="glass rounded-3xl border border-white/5 divide-y divide-white/5">
          {data.staff.map((staff) => (
            <li key={staff._id} aria-label={staff.name} className="p-4 grid lg:grid-cols-[10rem_1fr] gap-3">
              <div className="min-w-0"><p className="font-bold text-soft-white break-words">{staff.name}</p><p className="text-xs text-muted">{staff.role}</p></div>
              <div className="grid grid-cols-2 min-[480px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {days.map((day) => {
                  const shifts = data.shifts.filter((s) => s.staff === staff._id && s.day === day);
                  const off = data.leave.some((l) => l.staff === staff._id && l.from <= day && l.to >= day);
                  const label = dayName(day, { weekday: 'short', day: 'numeric' });
                  return (
                    <div key={day} className={`rounded-xl border p-2 space-y-1.5 min-w-0 ${day === data.today ? 'border-gold/40' : 'border-white/10'}`}>
                      <p className="text-xs text-muted">{label}</p>
                      {off && <p className="text-xs text-success font-bold">On leave</p>}
                      {shifts.map((shift) => (
                        <button key={shift._id} type="button" disabled={!staff.mayPlan} onClick={() => setOpen({ staff, day, shift })} aria-label={`${staff.name}, ${label}, ${shift.from} to ${shift.to}${shift.publishedAt ? '' : ', draft'}`}
                          className={`w-full min-h-[44px] rounded-lg px-1.5 py-1 text-xs font-bold text-soft-white border ${shift.publishedAt ? 'border-gold/40 bg-gold/10' : 'border-dashed border-white/40'}`}>
                          {shift.from}–{shift.to}{!shift.publishedAt && <span className="block font-normal text-muted">Draft</span>}{shift.note && <span className="block font-normal text-muted break-words">{shift.note}</span>}
                        </button>
                      ))}
                      {!off && staff.mayPlan && <button type="button" onClick={() => setOpen({ staff, day })} aria-label={`Add a shift for ${staff.name} on ${label}`} className="w-full min-h-[44px] rounded-lg text-muted hover:text-gold hover:bg-white/5 text-lg">+</button>}
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
      {open?.staff && (
        <Dialog title={`${open.staff.name}, ${dayName(open.day)}`} onClose={() => setOpen(null)}>
          <ShiftForm {...open} busy={busy} onSave={(body) => save(() => (open.shift ? api.put(`/work/roster/${open.shift._id}`, body) : api.post('/work/roster', body)), 'Shift saved', saved)} onRemove={() => save(() => api.delete(`/work/roster/${open.shift._id}`), 'Shift removed', saved)} />
        </Dialog>
      )}
      {open?.copy && (
        <Dialog title="Copy a week" onClose={() => setOpen(null)}>
          <CopyForm monday={monday} busy={busy} onSave={(body) => save(() => api.post('/work/roster/copy', body), '', ({ data: result }) => { toast.success(`${result.copied} ${result.copied === 1 ? 'shift' : 'shifts'} copied`); setSkipped(result.skipped); saved(); })} />
        </Dialog>
      )}
    </div>
  );
};

/** Who works when, and who is away. */
const Roster = () => {
  const [tab, setTab] = useState('week');
  return (
    <div className="space-y-6">
      <PageTitle title="Roster">Shifts stay drafts until you publish them. Staff then see them under My Work.</PageTitle>
      <div role="tablist" aria-label="Roster" className="flex gap-2">
        {[['week', 'Shifts'], ['leave', 'Leave']].map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={tab === id ? 'dx-btn-primary' : 'dx-btn-ghost'}>{label}</button>)}
      </div>
      {tab === 'week' ? <Week /> : <LeaveList />}
    </div>
  );
};

export default Roster;
