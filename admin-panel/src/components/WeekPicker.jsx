import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays } from '../utils/dayText';
import { dayName } from '../utils/moneyText';

const short = { day: 'numeric', month: 'short' };

const WeekPicker = ({ monday, onChange }) => (
  <div className="flex items-center gap-2">
    <button type="button" onClick={() => onChange(addDays(monday, -7))} aria-label="Earlier week" className="dx-round"><ChevronLeft className="w-5 h-5" aria-hidden="true" /></button>
    <p className="font-semibold text-center min-w-[8.5rem]" aria-live="polite">{dayName(monday, short)} to {dayName(addDays(monday, 6), short)}</p>
    <button type="button" onClick={() => onChange(addDays(monday, 7))} aria-label="Later week" className="dx-round"><ChevronRight className="w-5 h-5" aria-hidden="true" /></button>
  </div>
);

export default WeekPicker;
