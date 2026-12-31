import { useState } from 'react';
import { Image as ImageIcon, Plus } from 'lucide-react';
import api, { socket } from '../../services/api';
import Dialog from '../Dialog';
import OptionsEditor from '../OptionsEditor';
import { Card, Field, Notice, Toggle } from '../ui';
import { useSave } from '../../hooks/useSave';

const formOf = (dish, category) => ({
  name: dish?.name || '', description: dish?.description || '', code: dish?.code || '', pctCode: dish?.pctCode || '',
  category: dish?.category || category, price: dish?.price ?? '', image: dish?.image || '',
  isSpecial: Boolean(dish?.isSpecial), isVegetarian: Boolean(dish?.isVegetarian), spicyLevel: dish?.spicyLevel || 0, preparationTime: dish?.preparationTime || '',
  variants: (dish?.variants || []).map(({ _id, name, price, prepTime }) => ({ _id, name, price, prepTime })), variationGroups: dish?.variationGroups || [],
});

const Photo = ({ url }) => {
  const [broken, setBroken] = useState('');
  const shown = url && broken !== url;
  return (
    <div className="h-[220px] rounded-[20px] bg-tint flex items-center justify-center overflow-hidden">
      {shown ? <img src={url} alt="" onError={() => setBroken(url)} className="w-[200px] h-[200px] rounded-full object-cover" /> : <ImageIcon className="w-12 h-12 text-soft" aria-hidden="true" />}
    </div>
  );
};

/** One dish: its name, sizes, choices, photo and traits. */
const DishEditor = ({ dish, categories, onClose, onSaved }) => {
  const [form, setForm] = useState(() => formOf(dish, categories[0] || ''));
  const [forSale, setForSale] = useState(dish?.isAvailable !== false);
  const [problem, setProblem] = useState('');
  const { busy, save } = useSave();
  const set = (change) => setForm({ ...form, ...change });
  const setSize = (index, change) => set({ variants: form.variants.map((v, i) => (i === index ? { ...v, ...change } : v)) });
  const sized = form.variants.length > 0;
  const done = () => { socket.emit('adminAction', { type: 'menuUpdate' }); onSaved(); };

  const submit = (event) => {
    event.preventDefault();
    const names = form.variants.map((v) => v.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) { setProblem('Two sizes have the same name.'); return; }
    setProblem('');
    // With sizes, the price of the first one stands for the dish.
    const body = { ...form, spicyLevel: Number(form.spicyLevel) || 0, preparationTime: Number(form.preparationTime) || null, hasVariants: sized, ...(sized && { price: form.variants[0].price }) };
    save(async () => {
      const { data } = dish ? await api.put(`/products/${dish._id}`, body) : await api.post('/products', body);
      if (forSale !== (dish?.isAvailable !== false)) await api.patch(`/products/${data._id}/availability`, { isAvailable: forSale });
    }, `${form.name} saved`, done);
  };
  const remove = () => {
    if (!window.confirm(`Delete ${dish.name} from the menu? This cannot be undone.`)) return;
    save(() => api.delete(`/products/${dish._id}`), `${dish.name} deleted`, done);
  };

  return (
    <Dialog page title={dish ? dish.name : 'New dish'} note={dish ? 'Changes count for new orders only.' : 'Guests see it as soon as you save.'} onClose={onClose}
      actions={<button type="submit" form="dish" disabled={busy} className="dx-btn-primary">{busy ? 'Saving…' : 'Save dish'}</button>}>
      <form id="dish" onSubmit={submit} className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          {problem && <Notice kind="error">{problem}</Notice>}
          <Card title="Basics" className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3.5">
              <Field label="Name" required maxLength={120} data-autofocus value={form.name} onChange={(e) => set({ name: e.target.value })} />
              <div><label htmlFor="dish-category" className="dx-label">Category</label><select id="dish-category" required value={form.category} onChange={(e) => set({ category: e.target.value })} className="dx-input">{[...new Set([form.category, ...categories])].filter(Boolean).map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
              <Field label="Code for the counter (optional)" maxLength={12} placeholder="P1" value={form.code} onChange={(e) => set({ code: e.target.value })} />
            </div>
            <div><label htmlFor="dish-description" className="dx-label">Description</label><textarea id="dish-description" required rows="2" value={form.description} onChange={(e) => set({ description: e.target.value })} className="dx-input" /></div>
            <div className="grid sm:grid-cols-3 gap-3.5">
              {!sized && <Field label="Price (Rs.)" type="number" min="0" step="0.01" required value={form.price} onChange={(e) => set({ price: e.target.value })} />}
              <Field label="Spicy, 0 to 3" type="number" min="0" max="3" step="1" value={form.spicyLevel} onChange={(e) => set({ spicyLevel: e.target.value })} />
              <Field label="Ready in, minutes (optional)" hint="Guests see it on the menu. Leave it empty to show no time." type="number" min="1" max="600" step="1" value={form.preparationTime} onChange={(e) => set({ preparationTime: e.target.value })} />
              <Field label="PCT code for PRA (optional)" hint="Only if it differs from your usual one" maxLength={9} inputMode="numeric" pattern="[0-9]{4}[.]?[0-9]{4}" title="8 digits" placeholder="98010000" value={form.pctCode} onChange={(e) => set({ pctCode: e.target.value })} />
            </div>
          </Card>
          <Card title="Sizes">
            {!sized && <p className="text-sm text-soft">One size, at the price above.</p>}
            <ul className="space-y-4 sm:space-y-2.5">
              {form.variants.map((size, i) => (
                <li key={i} className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto] items-end gap-x-3 gap-y-2">
                  <Field className="max-sm:col-span-2" label={`Size ${i + 1}`} required maxLength={40} placeholder="Full" value={size.name} onChange={(e) => setSize(i, { name: e.target.value })} />
                  <Field label="Price (Rs.)" aria-label={`Price of size ${i + 1}`} type="number" min="0" step="0.01" required value={size.price} onChange={(e) => setSize(i, { price: e.target.value })} />
                  <button type="button" onClick={() => set({ variants: form.variants.filter((_, n) => n !== i), ...(form.variants.length === 1 && { price: size.price }) })} aria-label={`Remove size ${size.name || i + 1}`} className="dx-link sm:mb-1.5 justify-self-start">Remove</button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => set({ variants: [...form.variants, { name: '', price: sized ? '' : form.price }] })} className="dx-link mt-3"><Plus className="w-4 h-4" aria-hidden="true" />Add a size</button>
          </Card>
          <OptionsEditor groups={form.variationGroups} onChange={(variationGroups) => set({ variationGroups })} />
        </div>
        <div className="space-y-5 min-w-0">
          <Card title="Photo" className="space-y-4">
            <Photo url={form.image} />
            <Field label="Image URL" hint="The address of a picture on the internet" placeholder="https://…" value={form.image} onChange={(e) => set({ image: e.target.value })} />
          </Card>
          <Card title="Traits">
            <Toggle label="Vegetarian" checked={form.isVegetarian} onChange={(isVegetarian) => set({ isVegetarian })} />
            <Toggle label="Special" checked={form.isSpecial} onChange={(isSpecial) => set({ isSpecial })} />
            <Toggle label="For sale" checked={forSale} onChange={setForSale} />
          </Card>
          {dish && <button type="button" disabled={busy} onClick={remove} className="dx-btn-danger w-full">Delete dish</button>}
        </div>
      </form>
    </Dialog>
  );
};

export default DishEditor;
