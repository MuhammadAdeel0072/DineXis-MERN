import { useEffect, useRef, useState } from 'react';
import { Plus, Tag } from 'lucide-react';
import api, { socket } from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { Card, Field, LoadError, Notice } from '../components/ui';
import { Loading } from '../components/stock/parts';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { money } from '../utils/moneyText';

const STATES = { live: ['Running', 'dx-badge-success'], scheduled: ['Not started', 'dx-badge-info'], ended: ['Ended', 'dx-badge-error'], off: ['Switched off', ''] };
const dayText = (value) => new Date(value).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const dates = (deal) => (deal.state === 'scheduled' && deal.startDate ? `Starts ${dayText(deal.startDate)}` : deal.endDate ? `${deal.state === 'ended' ? 'Ended' : 'Until'} ${dayText(deal.endDate)}` : 'No end date');
const reduction = (deal) => (deal.discountPercentage > 0 ? `${deal.discountPercentage}% off` : `${money(deal.discountAmount)} off`);
const dayOf = (value) => (value ? String(value).split('T')[0] : '');

const formOf = (deal) => ({
  title: deal?.title || '', description: deal?.description || '',
  // One choice stands for a dish ("p:id"), a category ("c:name") or everything.
  target: deal?.productId ? `p:${deal.productId._id || deal.productId}` : deal?.category ? `c:${deal.category}` : '',
  kind: deal && !(deal.discountPercentage > 0) ? 'amount' : 'percent',
  discount: deal ? String(deal.discountPercentage > 0 ? deal.discountPercentage : deal.discountAmount || '') : '',
  startDate: deal ? dayOf(deal.startDate) : null, // null: today, until another day is chosen
  endDate: dayOf(deal?.endDate),
});

const DealForm = ({ deal, today = '', dishes, categories, busy, onSave, titleRef }) => {
  const [form, setForm] = useState(() => formOf(deal));
  const [error, setError] = useState('');
  const set = (change) => { setForm({ ...form, ...change }); setError(''); };
  const id = deal ? 'edit' : 'new';
  const start = form.startDate ?? today;
  const submit = (event) => {
    event.preventDefault();
    if (start && form.endDate && form.endDate < start) { setError('The end must be on or after the start.'); return; }
    const amount = Number(form.discount);
    onSave({
      title: form.title.trim(), description: form.description, startDate: start, endDate: form.endDate,
      discountPercentage: form.kind === 'percent' ? amount : 0, discountAmount: form.kind === 'amount' ? amount : 0,
      productId: form.target.startsWith('p:') ? form.target.slice(2) : null, category: form.target.startsWith('c:') ? form.target.slice(2) : null,
      image: deal?.image || '', isActive: deal ? deal.isActive !== false : true,
    }, () => setForm(formOf(null)));
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className={`grid sm:grid-cols-2 gap-3.5 ${deal ? '' : 'xl:grid-cols-[1.2fr_1.2fr_1.3fr_1fr_1fr]'}`}>
        <div><label htmlFor={`${id}-title`} className="dx-label">Title</label><input ref={titleRef} id={`${id}-title`} required maxLength={120} placeholder="e.g. Summer Feast Sale" value={form.title} onChange={(e) => set({ title: e.target.value })} className="dx-input" /></div>
        <div><label htmlFor={`${id}-target`} className="dx-label">For a dish or category</label>
          <select id={`${id}-target`} value={form.target} onChange={(e) => set({ target: e.target.value })} className="dx-input">
            <option value="">All products</option>
            <optgroup label="Categories">{categories.map((c) => <option key={c} value={`c:${c}`}>{c}</option>)}</optgroup>
            <optgroup label="Dishes">{dishes.map((d) => <option key={d._id} value={`p:${d._id}`}>{d.name}</option>)}</optgroup>
          </select></div>
        <div><label htmlFor={`${id}-discount`} className="dx-label">Discount</label>
          <div className="flex gap-2"><input id={`${id}-discount`} type="number" inputMode="decimal" min="0.01" max={form.kind === 'percent' ? 100 : undefined} step="any" required placeholder="15" value={form.discount} onChange={(e) => set({ discount: e.target.value })} className="dx-input min-w-0" />
            <select aria-label="Percentage or fixed amount" value={form.kind} onChange={(e) => set({ kind: e.target.value })} className="dx-input !w-[5.5rem] shrink-0"><option value="percent">%</option><option value="amount">Rs.</option></select></div></div>
        <Field label="Start" type="date" value={start} onChange={(e) => set({ startDate: e.target.value })} />
        <Field label="End (optional)" type="date" min={start || undefined} value={form.endDate} onChange={(e) => set({ endDate: e.target.value })} />
      </div>
      <Field label="Text for guests (optional)" maxLength={300} placeholder="Shown with the deal" value={form.description} onChange={(e) => set({ description: e.target.value })} />
      {error && <Notice kind="error">{error}</Notice>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3"><button type="submit" disabled={busy} className="dx-btn-primary">{busy ? 'Saving…' : deal ? 'Save deal' : 'Start this deal'}</button><p className="text-sm text-soft">A percentage or a fixed amount, not both. Without an end date it runs until you stop it.</p></div>
    </form>
  );
};

/** Lower prices for a dish, a category or everything, for a time. */
const DealManagement = () => {
  const { data, error, load } = useLoad('/deals', 'Deals could not be loaded.');
  const products = useLoad('/products');
  const groups = useLoad('/categories');
  const settings = useLoad('/settings');
  const { busy, save } = useSave();
  const [editing, setEditing] = useState(null);
  const title = useRef(null);
  useEffect(() => {
    const events = ['dealCreated', 'dealUpdated', 'dealDeleted'];
    events.forEach((e) => socket.on(e, load));
    return () => events.forEach((e) => socket.off(e, load));
  }, [load]);

  const deals = Array.isArray(data) ? data : [];
  const dishes = Array.isArray(products.data) ? products.data : [];
  const categories = (Array.isArray(groups.data) ? groups.data : []).map((c) => (typeof c === 'string' ? c : c.name)).filter(Boolean);
  const count = (state) => deals.filter((d) => d.state === state).length;
  const dishOf = (deal) => (deal.productId ? dishes.find((d) => d._id === (deal.productId._id || deal.productId)) || deal.productId : dishes.find((d) => d.category === deal.category && d.image));
  const targetText = (deal) => (deal.productId ? dishOf(deal)?.name || 'a dish' : deal.category ? `all ${deal.category}` : 'everything');
  const changed = (after) => () => { socket.emit('adminAction', { type: 'dealUpdate' }); after?.(); load(); };
  const close = () => setEditing(null);
  const form = { today: settings.data?.businessDate, dishes, categories, busy };
  const remove = (deal) => window.confirm(`Delete the deal ${deal.title}? This cannot be undone.`) && save(() => api.delete(`/deals/${deal._id}`), `${deal.title} deleted`, changed(close));
  const write = () => { title.current?.scrollIntoView({ block: 'center' }); title.current?.focus(); };

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Deals" actions={<button type="button" onClick={write} className="dx-btn-primary"><Plus className="w-4 h-4" aria-hidden="true" />Create deal</button>}>{data && `${count('live')} running, ${count('scheduled')} planned`}</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {!data ? !error && <Loading /> : deals.length === 0 ? <p className="dx-empty dx-card">No deals yet. Write your first one below.</p> : (
        <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {deals.map((deal) => {
            const [text, badge] = STATES[deal.state] || STATES.off;
            const photo = deal.image || dishOf(deal)?.image;
            return (
              <li key={deal._id} aria-label={deal.title} className="dx-card p-5 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-3">
                  <span className="w-[120px] h-[120px] rounded-full bg-tint overflow-hidden inline-flex items-center justify-center">{photo ? <img src={photo} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} className="w-full h-full object-cover" /> : <Tag className="w-10 h-10 text-rust" aria-hidden="true" />}</span>
                  <span className={`dx-badge ${badge}`}>{text}</span>
                </div>
                <h2 className="dx-h3 dx-break">{deal.title}</h2>
                <p className="dx-break">{reduction(deal)} {targetText(deal)}</p>
                {deal.description && <p className="text-sm text-soft dx-break">{deal.description}</p>}
                <p className="text-sm text-soft">{dates(deal)}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-auto pt-1">
                  <button type="button" onClick={() => setEditing(deal)} aria-label={`Edit deal ${deal.title}`} className="dx-btn-ghost dx-small">Edit</button>
                  {deal.state === 'ended' ? <button type="button" disabled={busy} onClick={() => remove(deal)} aria-label={`Delete deal ${deal.title}`} className="dx-link">Delete</button> : (
                    <button type="button" disabled={busy} onClick={() => save(() => api.put(`/deals/${deal._id}`, { isActive: deal.isActive === false }), deal.isActive === false ? `${deal.title} is on` : `${deal.title} stopped`, changed())} aria-label={`${deal.isActive === false ? 'Switch on' : 'Stop'} deal ${deal.title}`} className="dx-link">{deal.isActive === false ? 'Switch on' : 'Stop'}</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Card title="New deal"><DealForm {...form} titleRef={title} onSave={(body, clear) => save(() => api.post('/deals', body), `${body.title} saved`, changed(clear))} /></Card>
      {editing && (
        <Dialog wide title={editing.title} onClose={close}>
          <DealForm {...form} deal={editing} onSave={(body) => save(() => api.put(`/deals/${editing._id}`, body), `${body.title} saved`, changed(close))} />
          <button type="button" disabled={busy} onClick={() => remove(editing)} className="dx-btn-danger w-full mt-5">Delete deal</button>
        </Dialog>
      )}
    </div>
  );
};

export default DealManagement;
