import { useState } from 'react';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { Field, LoadError, Loading } from '../components/stock/parts';

const WHEN = { opening: 'Before opening', during: 'During the day', closing: 'At closing' };

const ListForm = ({ list, busy, onSave, onRemove }) => {
  const [form, setForm] = useState({ name: list?.name || '', when: list?.when || 'opening', items: list?.items.map(({ _id, text }) => ({ _id, text })) || [{ text: '' }] });
  const setItem = (index, text) => setForm({ ...form, items: form.items.map((item, i) => (i === index ? { ...item, text } : item)) });
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave({ ...form, items: form.items.filter((item) => item.text.trim()) }); }} className="space-y-4">
      <Field id="list-name" label="Name"><input id="list-name" required maxLength={60} data-autofocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="dx-input" /></Field>
      <Field id="list-when" label="When"><select id="list-when" value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} className="dx-input">{Object.entries(WHEN).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></Field>
      <fieldset className="space-y-2"><legend className="dx-label">To do</legend>
        {form.items.map((item, i) => (
          <div key={item._id || i} className="flex gap-2">
            <input aria-label={`Task ${i + 1}`} maxLength={200} value={item.text} onChange={(e) => setItem(i, e.target.value)} className="dx-input" />
            {form.items.length > 1 && <button type="button" onClick={() => setForm({ ...form, items: form.items.filter((_, n) => n !== i) })} aria-label={`Remove task ${i + 1}`} className="dx-btn-ghost text-xs shrink-0">Remove</button>}
          </div>
        ))}
        <button type="button" onClick={() => setForm({ ...form, items: [...form.items, { text: '' }] })} className="dx-btn-ghost">Add a task</button>
      </fieldset>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save checklist'}</button>
      {list && <button type="button" disabled={busy} onClick={onRemove} className="dx-btn-ghost w-full">Remove checklist</button>}
    </form>
  );
};

/** What has to be done every day, and who did it. */
const Checklists = () => {
  const { can } = useAuth();
  const owner = can('owner');
  const [day, setDay] = useState('');
  const { data, error, load } = useLoad(`/checklists${day ? `?day=${day}` : ''}`, 'The checklists could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null);
  const saved = () => { setOpen(null); load(); };
  const isToday = data && data.day === data.today;
  return (
    <div className="space-y-6">
      <PageTitle title="Checklists" actions={<>
        {data && <div><label htmlFor="list-day" className="dx-label">Day</label><input id="list-day" type="date" max={data.today} value={data.day} onChange={(e) => setDay(e.target.value)} className="dx-input !w-auto" /></div>}
        {owner && <button type="button" onClick={() => setOpen({})} className="dx-btn-primary self-end">Add checklist</button>}
      </>}>Everyone at the branch sees the same lists and ticks off what is done.</PageTitle>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : data.checklists.length === 0 ? <p className="dx-empty">{owner ? 'No checklists yet. Add one for opening or closing.' : 'The owner has not added any checklists yet.'}</p> : (
        <div className="grid lg:grid-cols-2 gap-6 items-start">
          {data.checklists.map((list) => (
            <section key={list._id} aria-label={list.name} className="glass rounded-3xl border border-white/5 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                <div className="min-w-0"><h2 className="font-bold text-soft-white break-words">{list.name}</h2><p className="text-sm text-muted">{WHEN[list.when]}, {list.items.filter((i) => i.done).length} of {list.items.length} done</p></div>
                {owner && <button type="button" onClick={() => setOpen(list)} aria-label={`Change ${list.name}`} className="dx-btn-ghost text-xs">Change</button>}
              </div>
              <ul>{list.items.map((item) => (
                <li key={item._id}><label className="flex items-start gap-3 min-h-[44px] py-2 text-soft-white">
                  <input type="checkbox" disabled={busy || !isToday} checked={Boolean(item.done)} onChange={() => save(() => api.post(`/checklists/${list._id}/items/${item._id}/tick`, { done: !item.done }), '', load)} className="w-5 h-5 mt-0.5 shrink-0 accent-[#d4af37]" />
                  <span className="min-w-0 break-words">{item.text}{item.done && <span className="block text-xs text-muted">{item.done.by}, {new Date(item.done.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}</span>
                </label></li>
              ))}</ul>
            </section>
          ))}
        </div>
      )}
      {open && <Dialog title={open._id ? `Change ${open.name}` : 'Add a checklist'} onClose={() => setOpen(null)}><ListForm list={open._id ? open : null} busy={busy} onSave={(body) => save(() => (open._id ? api.put(`/checklists/${open._id}`, body) : api.post('/checklists', body)), 'Checklist saved', saved)} onRemove={() => save(() => api.delete(`/checklists/${open._id}`), 'Checklist removed', saved)} /></Dialog>}
    </div>
  );
};

export default Checklists;
