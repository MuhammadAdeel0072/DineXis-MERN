import { useState } from 'react';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { Chips, Rows } from '../components/ui';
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
      {entry?.changes?.length > 0 && <div><p className="dx-label">Changes so far</p><ul className="text-sm text-soft space-y-1">{entry.changes.map((c) => <li key={c.at} className="break-words">{new Date(c.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}, {c.byName}: {c.reason}</li>)}</ul></div>}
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

const Entry = ({ entry, staff, disabled, onClick }) => (
  <button type="button" disabled={disabled} onClick={onClick} aria-label={`Change ${entry.from} to ${entry.to || 'now'} of ${staff.name}`} className="min-h-11 px-2.5 -mx-1 rounded-xl font-semibold text-left underline-offset-4 enabled:hover:bg-tint enabled:hover:underline">
    {entry.from} to {entry.to || 'now, still here'}
  </button>
);

/** What was worked, next to what was planned. */
const Hours = () => {
  const thisWeek = mondayOf(localToday());
  const [monday, setMonday] = useState(thisWeek);
  const { data, error, load } = useLoad(`/work/hours?from=${monday}&to=${addDays(monday, 6)}`, 'The hours could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null); // { staff, day, entry } or { staff, pin: true }
  const saved = () => { setOpen(null); load(); };

  const row = ({ staff, days, totals, mayChange }) => {
    const change = (day, entry) => () => setOpen({ staff, day, entry });
    const now = days.find((d) => d.day === data.today);
    const notes = [
      now?.absent ? ['Absent today', 'error'] : totals.absences > 0 && [`Absent ${totals.absences}`, 'error'],
      now?.lateBy > 0 && [`${now.lateBy} min late`, 'warning'],
      totals.paidLeave > 0 && [`Paid leave ${totals.paidLeave}`, 'info'], totals.unpaidLeave > 0 && [`Unpaid leave ${totals.unpaidLeave}`, 'info'],
      days.some((d) => d.entries.some((e) => e.changes.length)) && ['Corrected', 'info'],
    ].filter(Boolean);
    const rest = days.filter((d) => d !== now);
    return {
      key: staff._id, label: staff.name,
      cells: [
        <p className="font-semibold">{staff.name}</p>,
        now?.entries.length ? now.entries.map((entry) => <Entry key={entry._id} entry={entry} staff={staff} disabled={!mayChange} onClick={change(now.day, entry)} />) : <span className="text-soft">{now ? (now.leave ? 'On leave' : 'Not here') : monday === thisWeek ? 'Not planned' : 'Another week'}</span>,
        hoursText(totals.minutes), totals.late || 0,
        notes.length > 0 && <span className="flex flex-wrap gap-1.5 justify-end tabled:justify-start">{notes.map(([text, tone]) => <span key={text} className={`dx-badge dx-badge-${tone}`}>{text}</span>)}</span>,
        mayChange && <><button type="button" onClick={() => setOpen({ staff, day: data.today < addDays(monday, 6) ? data.today : monday })} aria-label={`Enter hours for ${staff.name}`} className="dx-btn-ghost dx-small">Enter hours</button>
          <button type="button" onClick={() => setOpen({ staff, pin: true })} aria-label={`Set the PIN of ${staff.name}`} className="dx-btn-ghost dx-small">Set PIN</button></>,
      ],
      foot: rest.length > 0 && (
        <details open={monday !== thisWeek}>
          <summary className="dx-link !text-sm">Day by day</summary>
          <ul className="divide-y divide-line">{rest.map((d) => (
            <li key={d.day} className="py-1.5 flex flex-wrap items-center gap-x-5 gap-y-1">
              <span className="w-24 font-semibold text-ink">{dayName(d.day, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              <span className="lg:w-44">{d.shifts.length ? `Planned ${d.shifts.map((s) => `${s.from} to ${s.to}`).join(', ')}` : 'Not planned'}</span>
              <span className="text-ink">{d.entries.map((entry) => <Entry key={entry._id} entry={entry} staff={staff} disabled={!mayChange} onClick={change(d.day, entry)} />)}</span>
              {d.entries.length > 0 && !d.entries.some((e) => e.open) && <span className="text-ink">{hoursText(d.minutes)}</span>}
              {d.lateBy > 0 && <span className="dx-badge dx-badge-warning">{d.lateBy} min late</span>}
              {d.absent && <span className="dx-badge dx-badge-error">Absent</span>}
              {d.leave && <span className="dx-badge dx-badge-info">{d.leave.paid ? 'Paid leave' : 'Unpaid leave'}</span>}
              {d.mark && !d.entries.length && d.mark !== 'Absent' && <span className="dx-badge">{d.mark}, no times</span>}
            </li>
          ))}</ul>
        </details>
      ),
    };
  };

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Hours">From the time clock. Corrections need a reason, and the times before stay on record.</PageTitle>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Chips label="Week" value={monday} onChange={setMonday} options={[[thisWeek, 'This week'], [addDays(thisWeek, -7), 'Last week']]} />
        <WeekPicker monday={monday} onChange={setMonday} />
      </div>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <Rows fit="l" label="Hours" cols="minmax(8rem,1fr) 12rem 7rem 3.5rem minmax(8rem,1fr) 15.5rem" head={['Person', 'Today', monday === thisWeek ? 'This week>' : 'That week>', 'Late>', 'Note', '']} empty="No staff yet." items={data.people.map(row)} />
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
