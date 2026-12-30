import { Choice } from './ui';
import { money } from '../utils/money';

/** Rewards the customer can pay for with points, for one order. */
const RewardPicker = ({ loyalty, food, value, onChange }) => {
  if (!loyalty?.rewards.length) return null;
  const why = (r) => {
    if (loyalty.loyaltyPoints < r.points) return `${r.points - loyalty.loyaltyPoints} more points needed`;
    if (food < r.minOrder) return `For food from ${money(r.minOrder)}`;
    if (food <= r.value) return `The food must cost more than ${money(r.value)}`;
    return '';
  };
  return (
    <fieldset className="mt-8 min-w-0">
      <legend className="font-bold">Use your points</legend>
      <p className="text-sm text-soft mb-3">You have {loyalty.loyaltyPoints.toLocaleString('en-US')} points. One reward for each order.</p>
      <div className="space-y-3">
        <Choice name="reward" title="No reward, keep my points" checked={!value} onChange={() => onChange('')} />
        {loyalty.rewards.map((r) => { const blocked = why(r); return <Choice key={r._id} name="reward" title={r.name} text={`${r.points} points for ${money(r.value)} off${blocked ? `. ${blocked}` : ''}`} checked={value === r._id} disabled={Boolean(blocked) && value !== r._id} onChange={() => onChange(r._id)} />; })}
      </div>
    </fieldset>
  );
};

export default RewardPicker;
