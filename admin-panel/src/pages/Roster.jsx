import { useState } from 'react';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import WeekPicker from '../components/WeekPicker';
import LeaveList from '../components/LeaveList';
import { Notice, Rows } from '../components/ui';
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
      <p className="dx-hint">An end before the start means after midnight.</p>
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
      <p className="text-sm text-ink">Its shifts are added to the week of {dayName(monday)}. Shifts that clash or fall on leave are left out and listed for you.</p>
      <button type="submit" disabled={busy || !from} className="dx-btn-primary w-full">{busy ? 'Copying…' : 'Copy shifts'}</button>
    </form>
  );
};

/** Who works when, and who is away. */
const Roster = () => {
  const [monday, setMonday] = useState(() => mondayOf(localToday()));
  const { data, error, load } = useLoad(`/work/roster?from=${monday}&to=${addDays(monday, 6)}`, 'The roster could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null); // { staff, day, shift } or { copy: true }
  const [skipped, setSkipped] = useState([]);
  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(monday, n));
  const nameOf = (day) => dayName(day, { weekday: 'short', day: 'numeric' });
  const saved = () => { setOpen(null); load(); };
  const drafts = data?.shifts.filter((s) => !s.publishedAt).length || 0;

  const cell = (staff, day) => {
    const shifts = data.shifts.filter((s) => s.staff === staff._id && s.day === day);
    const off = data.leave.some((l) => l.staff === staff._id && l.from <= day && l.to >= day);
    const mayAdd = !off && staff.mayPlan;
    return (
      <div className="flex flex-wrap items-center gap-x-1 justify-end tabled:gap-x-0 tabled:justify-start">
        {off && <span className="dx-badge dx-badge-info">Leave</span>}
        {shifts.map((shift) => (
          <button key={shift._id} type="button" disabled={!staff.mayPlan} onClick={() => setOpen({ staff, day, shift })} aria-label={`${staff.name}, ${nameOf(day)}, ${shift.from} to ${shift.to}${shift.publishedAt ? '' : ', draft'}`}
            className={`min-h-11 rounded-xl px-2 tabled:px-1 py-1 text-left text-sm tabled:text-[13px] font-semibold transition duration-200 enabled:hover:bg-tint ${shift.publishedAt ? '' : 'border border-dashed border-edge'}`}>
            {shift.from}<span aria-hidden="true">–</span>{shift.to}
            {!shift.publishedAt && <span className="block text-[13px] text-warn">Draft</span>}
            {shift.note && <span className="block text-[13px] font-normal text-soft dx-break">{shift.note}</span>}
          </button>
        ))}
        {!off && !shifts.length && <span className="text-sm text-soft">Off</span>}
        {mayAdd && <button type="button" onClick={() => setOpen({ staff, day })} aria-label={`Add a shift for ${staff.name} on ${nameOf(day)}`} className="w-8 lg:w-6 min-h-11 inline-flex items-center justify-center rounded-xl text-soft hover:text-rust hover:bg-tint"><Plus className="w-4 h-4" aria-hidden="true" /></button>}
      </div>
    );
  };

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Roster" actions={<>
        <button type="button" onClick={() => setOpen({ copy: true })} className="dx-btn-ghost">Copy a week</button>
        <button type="button" disabled={busy || !drafts} onClick={() => save(() => api.post('/work/roster/publish', { from: monday, to: addDays(monday, 6) }), 'Published. Staff see these shifts now.', load)} className="dx-btn-primary">{drafts ? `Publish ${drafts} ${drafts === 1 ? 'shift' : 'shifts'}` : 'All published'}</button>
      </>}>Shifts stay drafts until you publish them. Staff then see them under My work.</PageTitle>
      <WeekPicker monday={monday} onChange={(day) => { setSkipped([]); setMonday(day); }} />
      {skipped.length > 0 && <Notice kind="warning" title="Not copied"><ul>{skipped.map((line) => <li key={line}>{line}</li>)}</ul></Notice>}
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <Rows label="Shifts" cols="minmax(7rem,9rem) repeat(7,minmax(0,1fr))" head={['Person', ...days.map((day) => (day === data.today ? `${nameOf(day)}, today` : nameOf(day)))]} empty="Add staff first, then plan their shifts here."
          items={data.staff.map((staff) => ({ key: staff._id, label: staff.name, cells: [<><p className="font-semibold">{staff.name}</p><p className="text-sm text-soft">{staff.role}</p></>, ...days.map((day) => cell(staff, day))] }))} />
      )}
      <LeaveList />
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

export default Roster;
