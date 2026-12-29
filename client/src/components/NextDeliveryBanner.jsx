import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar } from 'lucide-react';
import apiClient from '../services/apiClient';
import { hour } from '../utils/money';

/** The next delivery of an active meal plan. */
const NextDeliveryBanner = () => {
  const [plan, setPlan] = useState(null);
  useEffect(() => {
    let current = true;
    apiClient.get('/subscriptions').then(({ data }) => { if (current && Array.isArray(data)) setPlan(data.find((s) => s.status === 'ACTIVE') || null); }).catch((error) => console.error('The next delivery could not be loaded', error));
    return () => { current = false; };
  }, []);
  const next = plan?.schedule?.[0];
  if (!next) return null;
  return (
    <div className="flex items-center gap-4 bg-peach rounded-3xl p-4 mb-4">
      <span className="dx-tile bg-card"><Calendar className="w-5 h-5" aria-hidden="true" /></span>
      <p className="flex-1 min-w-0"><span className="block text-sm text-soft">From your meal plan</span><span className="block font-bold dx-break">{next.day}, {hour(next.time)}</span></p>
      <Link to="/plans" className="dx-btn-ghost dx-small">See plan</Link>
    </div>
  );
};

export default NextDeliveryBanner;
