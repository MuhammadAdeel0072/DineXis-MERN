import { Plus } from 'lucide-react';
import { Card, Toggle } from './ui';

const EMPTY_OPTION = { name: '', price: '', isAvailable: true };

/** Groups of choices for a dish, such as a crust, toppings or extras. */
const OptionsEditor = ({ groups, onChange }) => {
  const setGroup = (g, change) => onChange(groups.map((group, i) => (i === g ? { ...group, ...change } : group)));
  const setOption = (g, o, change) => setGroup(g, { options: groups[g].options.map((option, i) => (i === o ? { ...option, ...change } : option)) });
  return (
    <Card title="Choices and extras" className="space-y-4">
      <p className="text-sm text-soft">What guests can choose with this dish. Each price is added to the price of the dish or size. Deals do not lower it.</p>
      {groups.map((group, g) => (
        <fieldset key={g} className="min-w-0 rounded-[20px] border border-line p-4 space-y-3">
          <legend className="px-2 text-sm font-semibold">Group {g + 1}</legend>
          <div className="grid sm:grid-cols-2 gap-3">
            <input aria-label={`Name of group ${g + 1}`} placeholder="Extras" required maxLength={60} value={group.name} onChange={(e) => setGroup(g, { name: e.target.value })} className="dx-input" />
            <select aria-label={`How many of group ${g + 1}`} value={group.type} onChange={(e) => setGroup(g, { type: e.target.value })} className="dx-input">
              <option value="single">Guests choose one</option>
              <option value="multiple">Guests may choose several</option>
            </select>
          </div>
          <Toggle label="A choice is required" checked={Boolean(group.required)} onChange={(required) => setGroup(g, { required })} />
          <ul className="divide-y divide-line border-y border-line">
            {group.options.map((option, o) => (
              <li key={o} className="py-3 grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto_auto] items-center gap-x-3 gap-y-2">
                <input aria-label={`Choice ${o + 1} of group ${g + 1}`} placeholder="Extra cheese" required maxLength={60} value={option.name} onChange={(e) => setOption(g, o, { name: e.target.value })} className="dx-input max-sm:col-span-2" />
                <input aria-label={`Extra price of choice ${o + 1} of group ${g + 1} in rupees`} placeholder="Adds Rs." type="number" min="0" step="any" required value={option.price} onChange={(e) => setOption(g, o, { price: e.target.value })} className="dx-input" />
                <label className="flex items-center gap-2 min-h-11 text-sm"><input type="checkbox" checked={option.isAvailable !== false} onChange={(e) => setOption(g, o, { isAvailable: e.target.checked })} className="w-5 h-5" /> Available</label>
                {group.options.length > 1 && <button type="button" aria-label={`Remove choice ${o + 1} of group ${g + 1}`} onClick={() => setGroup(g, { options: group.options.filter((_, i) => i !== o) })} className="dx-link justify-self-start">Remove</button>}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-x-4">
            <button type="button" onClick={() => setGroup(g, { options: [...group.options, EMPTY_OPTION] })} className="dx-link"><Plus className="w-4 h-4" aria-hidden="true" />Add choice</button>
            <button type="button" onClick={() => onChange(groups.filter((_, i) => i !== g))} className="dx-link">Remove group {g + 1}</button>
          </div>
        </fieldset>
      ))}
      <button type="button" onClick={() => onChange([...groups, { name: '', type: 'single', required: false, options: [EMPTY_OPTION] }])} className="dx-link"><Plus className="w-4 h-4" aria-hidden="true" />Add a group of choices</button>
    </Card>
  );
};

export default OptionsEditor;
