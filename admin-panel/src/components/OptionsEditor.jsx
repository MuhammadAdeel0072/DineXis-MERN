import { Plus, Trash2 } from 'lucide-react';

const EMPTY_OPTION = { name: '', price: '', isAvailable: true };

/** Groups of choices for a dish, such as a crust, toppings or extras. */
const OptionsEditor = ({ groups, onChange }) => {
  const setGroup = (g, change) => onChange(groups.map((group, i) => (i === g ? { ...group, ...change } : group)));
  const setOption = (g, o, change) => setGroup(g, { options: groups[g].options.map((option, i) => (i === o ? { ...option, ...change } : option)) });
  return (
    <section aria-label="Choices" className="md:col-span-2 space-y-4 glass p-4 sm:p-6 rounded-2xl border border-white/5">
      <div>
        <h3 className="dx-label">Choices and extras</h3>
        <p className="text-sm text-muted">What guests can choose with this dish. Each price is added to the price of the dish or size. Deals do not lower it.</p>
      </div>
      {groups.map((group, g) => (
        <fieldset key={g} className="min-w-0 rounded-2xl border border-white/10 p-4 space-y-3">
          <legend className="px-2 text-sm font-bold text-soft-white">Group {g + 1}</legend>
          <div className="grid sm:grid-cols-2 gap-3">
            <input aria-label={`Name of group ${g + 1}`} placeholder="Toppings" required maxLength={60} value={group.name} onChange={(e) => setGroup(g, { name: e.target.value })} className="dx-input" />
            <select aria-label={`How many of group ${g + 1}`} value={group.type} onChange={(e) => setGroup(g, { type: e.target.value })} className="dx-input">
              <option value="single">Guests choose one</option>
              <option value="multiple">Guests may choose several</option>
            </select>
          </div>
          <label className="flex items-center gap-3 min-h-[44px] text-soft-white">
            <input type="checkbox" checked={group.required} onChange={(e) => setGroup(g, { required: e.target.checked })} className="w-5 h-5 accent-[#d4af37]" />
            A choice is required
          </label>
          {group.options.map((option, o) => (
            <div key={o} className="flex flex-wrap items-center gap-2">
              <input aria-label={`Choice ${o + 1} of group ${g + 1}`} placeholder="Extra cheese" required maxLength={60} value={option.name} onChange={(e) => setOption(g, o, { name: e.target.value })} className="dx-input flex-1 min-w-[8rem]" />
              <input aria-label={`Extra price of choice ${o + 1} of group ${g + 1} in rupees`} placeholder="Extra Rs." type="number" min="0" step="any" required value={option.price} onChange={(e) => setOption(g, o, { price: e.target.value })} className="dx-input !w-28" />
              <label className="flex items-center gap-2 min-h-[44px] text-sm text-soft-white"><input type="checkbox" checked={option.isAvailable !== false} onChange={(e) => setOption(g, o, { isAvailable: e.target.checked })} className="w-5 h-5 accent-[#d4af37]" /> Available</label>
              {group.options.length > 1 && <button type="button" aria-label={`Remove choice ${o + 1} of group ${g + 1}`} onClick={() => setGroup(g, { options: group.options.filter((_, i) => i !== o) })} className="dx-btn-ghost !p-0 w-11 h-11"><Trash2 className="w-4 h-4" aria-hidden="true" /></button>}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setGroup(g, { options: [...group.options, EMPTY_OPTION] })} className="dx-btn-ghost text-xs"><Plus className="w-4 h-4" aria-hidden="true" /> Add choice</button>
            <button type="button" onClick={() => onChange(groups.filter((_, i) => i !== g))} className="dx-btn-ghost text-xs"><Trash2 className="w-4 h-4" aria-hidden="true" /> Remove group {g + 1}</button>
          </div>
        </fieldset>
      ))}
      <button type="button" onClick={() => onChange([...groups, { name: '', type: 'single', required: false, options: [EMPTY_OPTION] }])} className="dx-btn-ghost"><Plus className="w-4 h-4" aria-hidden="true" /> Add a group of choices</button>
    </section>
  );
};

export default OptionsEditor;
