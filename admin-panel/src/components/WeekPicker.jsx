import { addDays } from '../utils/dayText';
import { dayName } from '../utils/moneyText';

const short = { day: 'numeric', month: 'short' };

const WeekPicker = ({ monday, onChange }) => (
  <div className="flex items-center gap-2">
    <button type="button" onClick={() => onChange(addDays(monday, -7))} className="dx-btn-ghost text-xs">Earlier</button>
    <p className="text-soft-white font-bold text-center min-w-[8.5rem]" aria-live="polite">{dayName(monday, short)} to {dayName(addDays(monday, 6), short)}</p>
    <button type="button" onClick={() => onChange(addDays(monday, 7))} className="dx-btn-ghost text-xs">Later</button>
  </div>
);

export default WeekPicker;
