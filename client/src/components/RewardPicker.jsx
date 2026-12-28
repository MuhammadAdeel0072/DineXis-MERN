import { Gift } from 'lucide-react';

/** Rewards the customer can pay for with points, for one order. */
const RewardPicker = ({ loyalty, food, value, onChange }) => {
  if (!loyalty?.rewards.length) return null;
  const why = (r) => {
    if (loyalty.loyaltyPoints < r.points) return `${r.points - loyalty.loyaltyPoints} more points needed`;
    if (food < r.minOrder) return `For food from Rs. ${r.minOrder}`;
    if (food <= r.value) return `The food must cost more than Rs. ${r.value}`;
    return '';
  };
  return (
    <fieldset className="mt-8 sm:mt-10 min-w-0">
      <legend className="text-lg font-bold text-white mb-1 flex items-center gap-2"><Gift className="w-5 h-5 text-gold" aria-hidden="true" /> Use your points</legend>
      <p className="text-sm text-muted mb-4">You have {loyalty.loyaltyPoints} points. One reward for each order.</p>
      <div className="space-y-2">
        {[{ _id: '', name: 'No reward, keep my points' }, ...loyalty.rewards].map((r) => {
          const blocked = r._id ? why(r) : '';
          return (
            <label key={r._id} className={`flex items-center gap-4 min-h-[52px] rounded-2xl border p-4 ${value === r._id ? 'border-gold bg-gold/10' : 'border-white/10'} ${blocked && value !== r._id ? 'opacity-60' : 'cursor-pointer'}`}>
              <input type="radio" name="reward" value={r._id} checked={value === r._id} disabled={Boolean(blocked) && value !== r._id} onChange={() => onChange(r._id)} className="w-5 h-5 shrink-0 accent-[var(--color-gold)]" />
              <span className="min-w-0"><span className="block font-bold text-white dx-break">{r.name}</span>{r._id && <span className="block text-sm text-muted">{r.points} points for Rs. {r.value} off{blocked ? `. ${blocked}` : ''}</span>}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
};

export default RewardPicker;
