import { Clock } from 'lucide-react';

const clock = (date) => new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** When to expect the order, from how long recent orders took. */
const ETAIndicator = ({ from, to, orderType }) => {
  if (!to) return null;
  const range = from && clock(from) !== clock(to) ? `Between ${clock(from)} and ${clock(to)}` : `Around ${clock(to)}`;
  return (
    <div role="status" className="bg-gold/10 border border-gold/20 rounded-[1.5rem] px-4 py-4 sm:px-8 sm:py-6 flex items-center gap-4">
      <Clock className="w-6 h-6 text-gold shrink-0" aria-hidden="true" />
      <div>
        <p className="text-sm text-muted">{orderType === 'pickup' ? 'Ready to collect' : 'Expected arrival'}</p>
        <p className="text-lg sm:text-2xl font-bold text-white tracking-tight dx-break">{range}</p>
        <p className="text-xs text-muted">Based on how long recent orders took</p>
      </div>
    </div>
  );
};

export default ETAIndicator;
