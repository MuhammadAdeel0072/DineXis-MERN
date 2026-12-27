import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import Dialog from './Dialog';
import { errorText } from '../utils/orderText';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EMPTY = { name: '', products: [], days: [], from: '', to: '', isActive: true };

const hoursText = (menu) => [menu.days.length ? menu.days.map((d) => DAYS[d].slice(0, 3)).join(', ') : 'Every day', menu.from ? `${menu.from} to ${menu.to}` : 'all day'].join(', ');

const MenuForm = ({ menu, dishes, busy, onSave, onRemove, onBack }) => {
  const [form, setForm] = useState(menu);
  const set = (change) => setForm({ ...form, ...change });
  const toggle = (key, value) => set({ [key]: form[key].includes(value) ? form[key].filter((v) => v !== value) : [...form[key], value] });
  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
      <div><label htmlFor="menu-name" className="dx-label">Name of the menu</label>
        <input id="menu-name" required maxLength={60} placeholder="Breakfast" value={form.name} onChange={(e) => set({ name: e.target.value })} className="dx-input" /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><label htmlFor="menu-from" className="dx-label">Served from</label><input id="menu-from" type="time" required={Boolean(form.to)} value={form.from} onChange={(e) => set({ from: e.target.value })} className="dx-input" /></div>
        <div><label htmlFor="menu-to" className="dx-label">Until</label><input id="menu-to" type="time" required={Boolean(form.from)} value={form.to} onChange={(e) => set({ to: e.target.value })} className="dx-input" /></div>
      </div>
      <p className="text-sm text-muted">Leave both empty for the whole day. An end before the start means after midnight.</p>
      <fieldset><legend className="dx-label">Days (none means every day)</legend>
        <div className="flex flex-wrap gap-x-4">{DAYS.map((day, i) => <label key={day} className="flex items-center gap-2 min-h-[44px] text-soft-white"><input type="checkbox" checked={form.days.includes(i)} onChange={() => toggle('days', i)} className="w-5 h-5 accent-[#d4af37]" />{day}</label>)}</div>
      </fieldset>
      <fieldset><legend className="dx-label">Dishes, {form.products.length} chosen</legend>
        <div className="max-h-56 overflow-y-auto grid sm:grid-cols-2 gap-x-4">{dishes.map((dish) => <label key={dish._id} className="flex items-center gap-2 min-h-[44px] text-soft-white min-w-0"><input type="checkbox" checked={form.products.includes(dish._id)} onChange={() => toggle('products', dish._id)} className="w-5 h-5 shrink-0 accent-[#d4af37]" /><span className="break-words min-w-0">{dish.name}</span></label>)}</div>
      </fieldset>
      <label className="flex items-center gap-3 min-h-[44px] text-soft-white"><input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} className="w-5 h-5 accent-[#d4af37]" /> This menu is in use</label>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onBack} className="dx-btn-ghost">Back</button>
        {form._id && <button type="button" disabled={busy} onClick={onRemove} className="dx-btn-danger">Remove menu</button>}
        <button type="submit" disabled={busy} className="dx-btn-primary flex-1">Save menu</button>
      </div>
    </form>
  );
};

/** Menus that are served at certain hours. */
const MenusDialog = ({ dishes, onClose }) => {
  const [menus, setMenus] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get('/menus').then((res) => { setMenus(res.data); setError(''); }).catch((err) => setError(errorText(err, 'Menus could not be loaded.'))), []);
  useEffect(() => { load(); }, [load]);

  const act = async (work, message) => {
    setBusy(true);
    try {
      await work();
      setForm(null);
      toast.success(message);
      await load();
    } catch (err) {
      toast.error(errorText(err, 'The menu could not be saved.'));
    } finally {
      setBusy(false);
    }
  };
  const save = ({ _id, name, products, days, from, to, isActive }) => {
    const body = { name, products, days, from, to, isActive };
    return act(() => (_id ? api.put(`/menus/${_id}`, body) : api.post('/menus', body)), `${name} saved`);
  };
  return (
    <Dialog wide title="Menus with hours" onClose={onClose}>
      {error && <p role="alert" className="dx-alert-error">{error}</p>}
      {form ? <MenuForm menu={form} dishes={dishes} busy={busy} onSave={save} onRemove={() => window.confirm(`Remove the menu ${form.name}? Its dishes stay, and are served all day.`) && act(() => api.delete(`/menus/${form._id}`), `${form.name} removed`)} onBack={() => setForm(null)} /> : (
        <div className="space-y-4">
          <p className="text-sm text-muted">Dishes on a menu can only be ordered during its hours. Dishes on no menu are always served.</p>
          {menus?.length === 0 && <p className="dx-empty">No menus yet.</p>}
          <ul className="space-y-3">
            {menus?.map((menu) => (
              <li key={menu._id} className="rounded-2xl border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0"><p className="font-bold text-soft-white break-words">{menu.name}</p><p className="text-sm text-muted">{hoursText(menu)}, {menu.products.length} dishes</p></div>
                <div className="flex items-center gap-3"><span className={`dx-badge ${menu.isOn ? 'dx-badge-success' : 'dx-badge-info'}`}>{menu.isOn ? 'Served now' : menu.isActive ? 'Not now' : 'Switched off'}</span><button type="button" onClick={() => setForm(menu)} aria-label={`Edit the menu ${menu.name}`} className="dx-btn-ghost text-xs">Edit</button></div>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setForm(EMPTY)} className="dx-btn-primary">Add a menu</button>
        </div>
      )}
    </Dialog>
  );
};

export default MenusDialog;
