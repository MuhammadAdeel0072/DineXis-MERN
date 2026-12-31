import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { ActionBar, Loading, Notice, PageHead, Sheet, Stepper } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import apiClient from '../services/apiClient';
import { dayValue } from '../utils/dates';
import { hour, money } from '../utils/money';
import { savedPhone } from '../utils/phone';

const PlanEditor = () => {
  const { user } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showMenuModal, setShowMenuModal] = useState(false);
  const [activeEditingDay, setActiveEditingDay] = useState(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [pendingSubscriptionId, setPendingSubscriptionId] = useState(null);
  const [isActivating, setIsActivating] = useState(false);
  const [restaurantSchedule, setRestaurantSchedule] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');

  // Subscription Logic States
  const [duration, setDuration] = useState('1W'); // '1W', '2W', '1M', '2M'
  const [startDate, setStartDate] = useState(() => dayValue());
  
  // Form State
  const [selectedDays, setSelectedDays] = useState([]);
  const [schedule, setSchedule] = useState({}); // { 'Monday': { time: '20:00', items: [] } }

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const durationOptions = useMemo(() => [
    { label: '1 Week', short: '1 wk', value: '1W', weeks: 1 },
    { label: '2 Weeks', short: '2 wk', value: '2W', weeks: 2 },
    { label: '1 Month', short: '1 mo', value: '1M', weeks: 4 },
    { label: '2 Months', short: '2 mo', value: '2M', weeks: 8 },
  ], []);

  const getAvailableTimes = (day) => {
    const dayConfig = restaurantSchedule.find(d => d.day === day);
    if (!dayConfig || !dayConfig.isOpen) return [];

    const times = [];
    const parseTime = (t) => {
        const [h, m] = t.split(':').map(Number);
        return h * 60 + m;
    };

    let startMinutes = parseTime(dayConfig.openTime);
    let endMinutes = parseTime(dayConfig.closeTime);

    if (endMinutes <= startMinutes) endMinutes += 1440; // Add 24 hours for midnight crossing

    for (let m = startMinutes; m <= endMinutes; m += 30) {
        const h = Math.floor(m / 60) % 24;
        const mins = m % 60;
        const timeStr = `${String(h).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
        const ampm = h >= 12 ? 'PM' : 'AM';
        const displayH = h % 12 || 12;
        times.push({ label: `${displayH}:${String(mins).padStart(2, '0')} ${ampm}`, value: timeStr });
    }
    return times;
  };

  const fetchRestaurantSchedule = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/schedule');
      setRestaurantSchedule(Array.isArray(data) ? data : []);
    } catch {
      setLoadError('We could not load the restaurant opening hours, so some delivery times may be unavailable.');
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/products');
      setProducts(Array.isArray(data) ? data : []);
    } catch {
      setLoadError('We could not load the menu. Please try again before choosing dishes.');
    }
  }, []);

  const fetchPlan = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await apiClient.get(`/subscriptions/${id}`);
      if (data && data.schedule) {
        const newSchedule = {};
        const newSelectedDays = [];
        
        data.schedule.forEach(s => {
          newSelectedDays.push(s.day);
          newSchedule[s.day] = {
            time: s.time,
            items: s.items.map(i => ({
              itemKey: `${i.product?._id || i.product}-${i.size}`,
              _id: i.product?._id || i.product,
              name: i.name,
              qty: i.qty,
              size: i.size,
              price: i.price,
              image: i.product?.image || ''
            }))
          };
        });
        
        setSelectedDays(newSelectedDays);
        setSchedule(newSchedule);
        if (data.duration) {
          const opt = durationOptions.find(o => o.label === data.duration);
          if (opt) setDuration(opt.value);
        }
        if (data.startDate) setStartDate(new Date(data.startDate).toISOString().split('T')[0]);
      }
    } catch {
      toast.error('We could not load this meal plan.');
      navigate('/plans');
    } finally {
      setLoading(false);
    }
  }, [id, navigate, durationOptions]);

  useEffect(() => {
    fetchProducts();
    fetchRestaurantSchedule();
    if (id) fetchPlan();
  }, [id, fetchProducts, fetchRestaurantSchedule, fetchPlan]);

  const endDate = useMemo(() => {
    if (!startDate) return null;
    const start = new Date(startDate);
    const option = durationOptions.find(o => o.value === duration);
    const end = new Date(start);
    end.setDate(start.getDate() + (option.weeks * 7));
    return end.toISOString().split('T')[0];
  }, [startDate, duration, durationOptions]);

  const toggleDay = (day) => {
    setFormError('');
    const dayConfig = restaurantSchedule.find(d => d.day === day);
    if (dayConfig && !dayConfig.isOpen) {
        setFormError(`The restaurant is closed on ${day}.`);
        return;
    }

    if (selectedDays.includes(day)) {
      setSelectedDays(selectedDays.filter(d => d !== day));
      const newSchedule = { ...schedule };
      delete newSchedule[day];
      setSchedule(newSchedule);
    } else {
      const availableTimes = getAvailableTimes(day);
      const defaultTime = availableTimes.length > 0 ? availableTimes[0].value : '20:00';
      
      setSelectedDays([...selectedDays, day]);
      setSchedule({
        ...schedule,
        [day]: { time: defaultTime, items: [] }
      });
    }
  };

  const handleTimeChange = (day, time) => {
    setSchedule({
      ...schedule,
      [day]: { ...schedule[day], time }
    });
  };

  const openMenuForDay = (day) => {
    setActiveEditingDay(day);
    setShowMenuModal(true);
  };

  const toggleItemForDay = (product, variantName, variantPrice) => {
    const dayData = schedule[activeEditingDay];
    const itemKey = `${product._id}-${variantName}`;
    const exists = dayData.items.find(i => i.itemKey === itemKey);

    let newItems;
    if (exists) {
      newItems = dayData.items.filter(i => i.itemKey !== itemKey);
    } else {
      newItems = [
        ...dayData.items,
        {
          itemKey,
          _id: product._id,
          name: product.name,
          qty: 1,
          size: variantName,
          price: variantPrice,
          image: product.image
        }
      ];
    }

    setSchedule({
      ...schedule,
      [activeEditingDay]: { ...dayData, items: newItems }
    });
  };

  const updateQtyForDay = (day, itemKey, delta) => {
    const dayData = schedule[day];
    const newItems = dayData.items.map(i => {
      if (i.itemKey === itemKey) {
        return { ...i, qty: Math.max(1, i.qty + delta) };
      }
      return i;
    });

    setSchedule({
      ...schedule,
      [day]: { ...dayData, items: newItems }
    });
  };

  const removeItemFromDay = (day, itemKey) => {
    const dayData = schedule[day];
    const newItems = dayData.items.filter(i => i.itemKey !== itemKey);
    setSchedule({
      ...schedule,
      [day]: { ...dayData, items: newItems }
    });
  };

  const calculateWeeklyTotal = () => {
    return Object.values(schedule).reduce((acc, dayData) => {
      return acc + dayData.items.reduce((dayAcc, item) => dayAcc + (item.price * item.qty), 0);
    }, 0);
  };

  const calculateFullTotal = () => {
    const weekly = calculateWeeklyTotal();
    const weeks = durationOptions.find(o => o.value === duration).weeks;
    return weekly * weeks;
  };

  const handleSave = async () => {
    if (isSubmitting) return;
    if (!startDate) {
      setFormError('Choose a start date for your plan.');
      return;
    }
    if (selectedDays.length === 0) {
      setFormError('Select at least one delivery day for your plan.');
      return;
    }

    for (const day of selectedDays) {
      if (!schedule[day].items || schedule[day].items.length === 0) {
        setFormError(`Choose at least one dish for ${day}.`);
        return;
      }
      
      // Time Validation
      const dayConfig = restaurantSchedule.find(d => d.day === day);
      if (dayConfig && dayConfig.isOpen) {
        const selectedTime = schedule[day].time;
        const { openTime, closeTime } = dayConfig;
        
        const isWithinRange = (time, open, close) => {
          if (open <= close) {
            return time >= open && time <= close;
          } else {
            // Handles midnight span (e.g., 17:00 to 02:00)
            return time >= open || time <= close;
          }
        };

        if (!isWithinRange(selectedTime, openTime, closeTime)) {
          setFormError(`${day} delivery must be between ${openTime} and ${closeTime}.`);
          return;
        }
      }
    }

    setFormError('');
    setIsSubmitting(true);
    try {
      const payload = {
        customerName: `${user.firstName} ${user.lastName}`,
        email: user.email,
        phone: savedPhone(user) || undefined,
        address: user.address || user.addresses?.[0]?.street || user.addresses?.[0]?.address || '',
        duration: durationOptions.find(o => o.value === duration).label,
        mealsPerDay: selectedDays.length > 0 ? schedule[selectedDays[0]].items.reduce((acc, i) => acc + i.qty, 0) : 1,
        deliveryDays: selectedDays,
        deliveryTime: selectedDays.length > 0 ? schedule[selectedDays[0]].time : '20:00',
        startDate,
        endDate,
        totalPrice: calculateFullTotal(),
        schedule: selectedDays.map(day => ({
          day,
          time: schedule[day].time,
          items: schedule[day].items.map(i => ({
            product: i._id,
            name: i.name,
            qty: i.qty,
            size: i.size,
            price: i.price,
            customizations: i.customizations
          }))
        }))
      };

      if (id) {
        await apiClient.put(`/subscriptions/${id}`, payload);
        toast.success('Meal plan updated');
        navigate('/plans');
      } else {
        const { data } = await apiClient.post('/subscriptions', payload);
        setPendingSubscriptionId(data._id);
        setShowPaymentModal(true);
        toast.success('Plan created. Confirm payment to start it.');
      }
    } catch (err) {
      setFormError(err.response?.data?.message || 'We could not save this plan. Your choices are still here — please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePaymentSuccess = async () => {
    setIsActivating(true);
    try {
      await apiClient.post(`/subscriptions/${pendingSubscriptionId}/activate`);
      toast.success('Payment confirmed. Your meal plan is now active.');
      navigate('/plans');
    } catch (err) {
      toast.error(err.response?.data?.message || 'We could not confirm payment. Your plan is saved as unpaid — you can pay from the meal plans page.');
      navigate('/plans'); // it is saved: staying here could save it twice
    } finally {
      setIsActivating(false);
      setShowPaymentModal(false);
    }
  };

  if (loading) return <div className="dx-narrow py-8"><Loading label="Loading your meal plan" /></div>;

  const chosenDays = days.filter((d) => selectedDays.includes(d));
  const emptyDays = chosenDays.filter((d) => !schedule[d]?.items.length);
  const length = durationOptions.find((o) => o.value === duration);
  const open = products.filter((p) => p.isAvailable);
  const later = () => { if (!isActivating) { setShowPaymentModal(false); navigate('/plans'); } };

  return (
    <div className="dx-narrow pb-8">
      <PageHead title={id ? 'Edit meal plan' : 'New meal plan'} backTo="/plans" />
      {loadError && <Notice kind="error" className="mb-5" title={loadError} action={<button type="button" onClick={() => { setLoadError(''); fetchProducts(); fetchRestaurantSchedule(); }} className="dx-btn-ghost dx-small">Try again</button>} />}
      <div className="space-y-5">
        <div role="group" aria-labelledby="plan-length">
          <p id="plan-length" className="dx-label">How long?</p>
          <div className="flex flex-wrap gap-2">{durationOptions.map((o) => <button key={o.value} type="button" aria-label={o.label} aria-pressed={duration === o.value} onClick={() => setDuration(o.value)} className="dx-chip">{o.short}</button>)}</div>
        </div>
        <div>
          <label htmlFor="plan-start-date" className="dx-label">Start date</label>
          <input id="plan-start-date" type="date" min={dayValue()} value={startDate} onChange={(e) => setStartDate(e.target.value)} className="dx-input" />
          {endDate && <p className="dx-hint">Ends on {new Date(`${endDate}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</p>}
        </div>
        <div role="group" aria-labelledby="plan-days">
          <p id="plan-days" className="dx-label">Delivery days</p>
          <div className="flex gap-1 min-[390px]:gap-1.5 md:gap-2">
            {days.map((d) => { const closed = restaurantSchedule.find((x) => x.day === d)?.isOpen === false; return <button key={d} type="button" aria-label={closed ? `${d}, closed` : d} title={closed ? `Closed on ${d}` : d} aria-pressed={selectedDays.includes(d)} disabled={closed} onClick={() => toggleDay(d)} className="dx-chip w-11 min-w-0 shrink px-0">{d[0]}</button>; })}
          </div>
        </div>
        {chosenDays.map((d) => (
          <section key={d} aria-label={d} className="dx-rise dx-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="dx-h3">{d}</h2>
              <div className="flex items-center gap-2"><label htmlFor={`plan-time-${d}`} className="text-sm text-soft">at</label><select id={`plan-time-${d}`} aria-label={`Delivery time on ${d}`} value={schedule[d].time} onChange={(e) => handleTimeChange(d, e.target.value)} className="dx-input w-auto min-h-[44px] py-1.5">{(getAvailableTimes(d).length ? getAvailableTimes(d) : [{ value: schedule[d].time, label: hour(schedule[d].time) }]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
            </div>
            <ul className="divide-y divide-line my-2">
              {schedule[d].items.map((item) => (
                <li key={item.itemKey} className="flex flex-wrap items-center gap-3 py-3">
                  <img src={item.image} alt="" className="dx-picture w-14 h-14 rounded-2xl" />
                  <p className="flex-1 min-w-[7rem]"><span className="block font-semibold dx-break">{item.name}</span><span className="block text-sm text-soft">{item.size} · {money(item.price * item.qty)}</span></p>
                  <div className="flex items-center ml-auto"><Stepper qty={item.qty} name={`${item.name} on ${d}`} onChange={(qty) => updateQtyForDay(d, item.itemKey, qty - item.qty)} /><button type="button" aria-label={`Remove ${item.name} from ${d}`} onClick={() => removeItemFromDay(d, item.itemKey)} className="dx-touch inline-flex items-center justify-center rounded-full text-soft hover:text-danger"><X className="w-5 h-5" aria-hidden="true" /></button></div>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => openMenuForDay(d)} aria-label={`Choose dishes for ${d}`} className="dx-btn-ghost dx-small"><Plus className="w-4 h-4" aria-hidden="true" />Choose dishes</button>
          </section>
        ))}
        {emptyDays.length > 0 && <Notice kind="warning" title={`No dishes for ${emptyDays.join(' and ')}`}>Choose dishes to continue.</Notice>}
      </div>
      <ActionBar className="md:mt-7">
        {formError && <Notice kind="error" className="mb-3">{formError}</Notice>}
        <p className="flex items-baseline justify-between mb-3"><span className="text-soft">{length.label}</span><strong className="text-xl">{money(calculateFullTotal())}</strong></p>
        <button type="button" onClick={handleSave} disabled={isSubmitting} className="dx-btn-primary w-full">{isSubmitting ? 'Saving…' : id ? 'Save changes' : 'Save and pay'}</button>
      </ActionBar>

      <Sheet wide open={showMenuModal} title={`Dishes for ${activeEditingDay}`} onClose={() => setShowMenuModal(false)}>
        <p className="dx-help mb-3">Press a size to add it or take it away.</p>
        {open.length === 0 ? <Notice kind="warning" action={<button type="button" onClick={fetchProducts} className="dx-btn-ghost dx-small">Try again</button>}>There are no dishes to choose from right now.</Notice> : (
          <ul className="divide-y divide-line">
            {open.map((product) => (
              <li key={product._id} className="flex items-center gap-4 py-3">
                <img src={product.image} alt="" loading="lazy" className="dx-picture w-16 h-16" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold dx-break mb-1.5">{product.name}</p>
                  <div className="flex flex-wrap gap-2">
                    {(product.variants?.length ? product.variants : [{ name: 'Regular', price: product.price }]).map((v) => {
                      const has = schedule[activeEditingDay]?.items.some((i) => i.itemKey === `${product._id}-${v.name}`);
                      return <button key={v.name} type="button" aria-pressed={Boolean(has)} aria-label={`${product.name}, ${v.name}, ${money(v.price)}`} onClick={() => toggleItemForDay(product, v.name, v.price)} className="dx-chip text-sm px-3.5">{v.name} · {money(v.price)}</button>;
                    })}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="sticky bottom-0 bg-card pt-3 -mb-1"><button type="button" onClick={() => setShowMenuModal(false)} className="dx-btn-primary w-full">Done · {money((schedule[activeEditingDay]?.items || []).reduce((sum, i) => sum + i.price * i.qty, 0))} for the day</button></div>
      </Sheet>

      <Sheet open={showPaymentModal} title="Confirm your payment" onClose={later}>
        <p className="dx-help mb-5">Your meal plan is saved. Confirm the payment of <strong className="text-ink">{money(calculateFullTotal())}</strong> for {length.label.toLowerCase()} to start it, or pay later from your meal plans. You can pause or stop at any time.</p>
        <div className="space-y-3"><button type="button" onClick={handlePaymentSuccess} disabled={isActivating} className="dx-btn-primary w-full">{isActivating ? 'Confirming…' : 'Confirm payment'}</button><button type="button" onClick={later} disabled={isActivating} className="dx-btn-ghost w-full">Pay later</button></div>
      </Sheet>
    </div>
  );
};

export default PlanEditor;
