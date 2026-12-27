import { useState } from 'react';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import WeekPicker from '../components/WeekPicker';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { Field, LoadError, Loading } from '../components/stock/parts';
import { addDays, hoursText, localToday, mondayOf } from '../utils/dayText';
import { dayName } from '../utils/moneyText';

const HoursForm = ({ entry, day, today, busy, onSave, onRemove }) => {
  const [form, setForm] = useState({ day, from: entry?.from || '', to: entry?.to || '', reason: '' });
  const input = (key, props) => <input id={`hours-${key}`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="dx-input" {...props} />;
  const explained = form.reason.trim().length >= 3;
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4">
      <Field id="hours-day" label="Day">{input('day', { type: 'date', required: true, max: today })}</Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="hours-from" label="Came">{input('from', { type: 'time', required: true, 'data-autofocus': true })}</Field>
        <Field id="hours-to" label="Left">{input('to', { type: 'time', required: true })}</Field>
      </div>
      <Field id="hours-reason" label="Reason" hint="Kept with the change, together with the times before it.">{input('reason', { required: true, minLength: 3, maxLength: 300, placeholder: 'e.g. forgot to clock out' })}</Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save hours'}</button>
      {entry && <button type="button" disabled={busy || !explained} onClick={() => onRemove(form.reason)} className="dx-btn-ghost w-full">{explained ? 'Take these hours out' : 'Take these hours out (give a reason first)'}</button>}
      {entry?.changes?.length > 0 && <div><p className="dx-label">Changes so far</p><ul className="text-sm text-muted space-y-1">{entry.changes.map((c) => <li key={c.at} className="break-words">{new Date(c.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}, {c.byName}: {c.reason}</li>)}</ul></div>}
    </form>
  );
};

const PinForm = ({ staff, busy, onSave }) => {
  const [pin, setPin] = useState('');
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave(pin); }} className="space-y-4">
      <Field id="new-pin" label="New PIN, 4 to 6 digits" hint={`Tell it to ${staff.name}. They can change it under My Work.`}><input id="new-pin" type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} required data-autofocus value={pin} onChange={(e) => setPin(e.target.value)} className="dx-input" /></Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save PIN'}</button>
    </form>
  );
};

const facts = ({ days, minutes, absences, late, paidLeave, unpaidLeave }) => [
  `${days} ${days === 1 ? 'day' : 'days'}, ${hoursText(minutes)}`, absences && `absent ${absences}`, late && `late ${late}`, paidLeave && `paid leave ${paidLeave}`, unpaidLeave && `unpaid leave ${unpaidLeave}`,
].filter(Boolean).join(', ');

/** What was worked, next to what was planned. */
const Hours = () => {
  const [monday, setMonday] = useState(() => mondayOf(localToday()));
  const { data, error, load } = useLoad(`/work/hours?from=${monday}&to=${addDays(monday, 6)}`, 'The hours could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null); // { staff, day, entry } or { staff, pin: true }
  const saved = () => { setOpen(null); load(); };
  return (
    <div className="space-y-6">
      <PageTitle title="Hours">From the time clock. Corrections need a reason, and the times before stay on record.</PageTitle>
      <WeekPicker monday={monday} onChange={setMonday} />
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : data.people.length === 0 ? <p className="dx-empty">No staff yet.</p> : (
        <ul className="space-y-4">
          {data.people.map(({ staff, days, totals, mayChange }) => (
            <li key={staff._id} aria-label={staff.name} className="glass rounded-3xl border border-white/5 p-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0"><p className="font-bold text-soft-white break-words">{staff.name}</p><p className="text-sm text-muted">{facts(totals)}</p></div>
                {mayChange && <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setOpen({ staff, pin: true })} aria-label={`Set the PIN of ${staff.name}`} className="dx-btn-ghost text-xs">Set PIN</button>
                  <button type="button" onClick={() => setOpen({ staff, day: data.today < addDays(monday, 6) ? data.today : monday })} aria-label={`Enter hours for ${staff.name}`} className="dx-btn-ghost text-xs">Enter hours</button>
                </div>}
              </div>
              {days.length > 0 && (
                <ul className="mt-3 divide-y divide-white/5">
                  {days.map((d) => (
                    <li key={d.day} className="py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span className="text-soft-white font-semibold w-24">{dayName(d.day, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                      <span className="text-muted">{d.shifts.length ? `Planned ${d.shifts.map((s) => `${s.from}–${s.to}`).join(', ')}` : 'Not planned'}</span>
                      {d.entries.map((entry) => (
                        <button key={entry._id} type="button" disabled={!mayChange} onClick={() => setOpen({ staff, day: d.day, entry })} aria-label={`Change ${entry.from} to ${entry.to || 'now'} of ${staff.name}`} className="min-h-[44px] px-3 rounded-lg border border-white/15 text-soft-white font-bold hover:border-gold/40 disabled:hover:border-white/15">
                          {entry.from}–{entry.to || 'now'}{entry.changes.length > 0 && <span className="font-normal text-muted"> corrected</span>}
                        </button>
                      ))}
                      {d.entries.length > 0 && !d.entries.some((e) => e.open) && <span className="text-soft-white">{hoursText(d.minutes)}</span>}
                      {d.lateBy > 0 && <span className="dx-badge dx-badge-warning">{d.lateBy} min late</span>}
                      {d.absent && <span className="dx-badge dx-badge-error">Absent</span>}
                      {d.leave && <span className="dx-badge dx-badge-info">{d.leave.paid ? 'Paid leave' : 'Unpaid leave'}</span>}
                      {d.mark && !d.entries.length && d.mark !== 'Absent' && <span className="dx-badge">{d.mark}, no times</span>}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && (
        <Dialog title={open.pin ? `PIN of ${open.staff.name}` : `Hours of ${open.staff.name}`} onClose={() => setOpen(null)}>
          {open.pin ? <PinForm staff={open.staff} busy={busy} onSave={(pin) => save(() => api.put(`/work/pins/${open.staff._id}`, { pin }), 'PIN saved', saved)} /> : (
            <HoursForm {...open} today={data.today} busy={busy}
              onSave={(form) => save(() => (open.entry ? api.put(`/work/hours/${open.entry._id}`, form) : api.post('/work/hours', { ...form, staffId: open.staff._id })), 'Hours saved', saved)}
              onRemove={(reason) => save(() => api.post(`/work/hours/${open.entry._id}/remove`, { reason }), 'Hours taken out', saved)} />
          )}
        </Dialog>
      )}
    </div>
  );
};

export default Hours;
