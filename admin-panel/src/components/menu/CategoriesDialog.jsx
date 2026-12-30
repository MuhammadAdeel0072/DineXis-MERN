import { useState } from 'react';
import { Check, X } from 'lucide-react';
import api, { socket } from '../../services/api';
import Dialog from '../Dialog';
import { useSave } from '../../hooks/useSave';

/** Add, rename and remove the groups of the menu. */
const CategoriesDialog = ({ categories, dishes, onChange, onClose }) => {
  const { busy, save } = useSave();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null); // { from, to }
  const countOf = (category) => dishes.filter((d) => d.category === category).length;
  const taken = (value, except) => categories.some((c) => c !== except && c.toLowerCase() === value.trim().toLowerCase());

  const add = (event) => {
    event.preventDefault();
    const category = name.trim();
    save(() => api.post('/categories', { name: category }), `${category} added`, () => { setName(''); socket.emit('adminAction', { type: 'categoryAdded', category }); onChange(); });
  };
  const rename = (event) => {
    event.preventDefault();
    const { from, to } = editing;
    // The server renames it on the dishes and deals, too.
    save(() => api.put(`/categories/${encodeURIComponent(from)}`, { name: to.trim() }), `Now called ${to.trim()}`, () => { setEditing(null); socket.emit('adminAction', { type: 'categoryUpdated', oldCategory: from, newCategory: to.trim() }); onChange(); });
  };
  const remove = (category) => {
    if (!window.confirm(`Delete the category ${category}?`)) return;
    save(() => api.delete(`/categories/${encodeURIComponent(category)}`), `${category} deleted`, () => { socket.emit('adminAction', { type: 'categoryDeleted', category }); onChange(); });
  };

  return (
    <Dialog wide title="Categories" onClose={onClose}>
      <form onSubmit={add} className="flex flex-wrap items-end gap-3 mb-4">
        <div className="flex-1 min-w-[12rem]"><label htmlFor="new-category" className="dx-label">New category</label><input id="new-category" data-autofocus required maxLength={60} placeholder="e.g. Desserts" value={name} onChange={(e) => setName(e.target.value)} className="dx-input" /></div>
        <button type="submit" disabled={busy || !name.trim() || taken(name)} className="dx-btn-primary">Add</button>
        {taken(name) && <p role="alert" className="w-full text-sm text-danger">This category is already there.</p>}
      </form>
      {categories.length === 0 && <p className="dx-empty">No categories yet.</p>}
      <ul className="divide-y divide-line">
        {categories.map((category) => {
          const used = countOf(category);
          return (
            <li key={category} aria-label={category} className="py-2.5">
              {editing?.from === category ? (
                <form onSubmit={rename} className="flex items-center gap-2">
                  <input autoFocus aria-label={`New name of ${category}`} required maxLength={60} value={editing.to} onChange={(e) => setEditing({ ...editing, to: e.target.value })} className="dx-input min-w-0" />
                  <button type="submit" disabled={busy || !editing.to.trim() || taken(editing.to, category)} aria-label="Save category name" className="dx-round"><Check className="w-5 h-5" aria-hidden="true" /></button>
                  <button type="button" onClick={() => setEditing(null)} aria-label="Do not rename" className="dx-round"><X className="w-5 h-5" aria-hidden="true" /></button>
                </form>
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <p className="flex-1 min-w-[8rem] font-semibold dx-break">{category} <span className="font-normal text-sm text-soft">{used} {used === 1 ? 'dish' : 'dishes'}</span></p>
                  <button type="button" onClick={() => setEditing({ from: category, to: category })} aria-label={`Edit category ${category}`} className="dx-link">Rename</button>
                  {used === 0 && <button type="button" disabled={busy} onClick={() => remove(category)} aria-label={`Delete category ${category}`} className="dx-link">Delete</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="dx-hint">A category with dishes cannot be deleted. Move its dishes first.</p>
    </Dialog>
  );
};

export default CategoriesDialog;
