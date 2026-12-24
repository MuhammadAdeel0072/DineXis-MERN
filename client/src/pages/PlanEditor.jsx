import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Calendar, Clock, ArrowLeft, Plus, Minus, Check, ChevronRight, Loader2, Package, ShoppingCart, Trash2, Edit3, X, Zap, CalendarDays } from 'lucide-react';
import apiClient from '../services/apiClient';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';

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
  const menuCloseRef = useRef(null);
  const paymentCloseRef = useRef(null);

  // Subscription Logic States
  const [duration, setDuration] = useState('1W'); // '1W', '2W', '1M', '2M'
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  
  // Form State
  const [selectedDays, setSelectedDays] = useState([]);
  const [schedule, setSchedule] = useState({}); // { 'Monday': { time: '20:00', items: [] } }

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const durationOptions = useMemo(() => [
    { label: '1 Week', value: '1W', weeks: 1 },
    { label: '2 Weeks', value: '2W', weeks: 2 },
    { label: '1 Month', value: '1M', weeks: 4 },
    { label: '2 Months', value: '2M', weeks: 8 },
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

  // Modal keyboard support: focus the close button, Escape closes.
  useEffect(() => {
    if (showMenuModal) menuCloseRef.current?.focus();
    if (showPaymentModal) paymentCloseRef.current?.focus();
    if (!showMenuModal && !showPaymentModal) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (showPaymentModal && !isActivating) { setShowPaymentModal(false); navigate('/plans'); }
      else if (showMenuModal) setShowMenuModal(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showMenuModal, showPaymentModal, isActivating, navigate]);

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
        setFormError(`DineXis is closed on ${day}, so deliveries are not available that day.`);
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

  const totalMeals = () => {
    const dailyMeals = Object.values(schedule).reduce((acc, dayData) => {
      return acc + dayData.items.reduce((dayAcc, item) => dayAcc + item.qty, 0);
    }, 0);
    const weeks = durationOptions.find(o => o.value === duration).weeks;
    return dailyMeals * weeks;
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
        phone: user.phone || user.phoneNumber,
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
    } finally {
      setIsActivating(false);
      setShowPaymentModal(false);
    }
  };

  if (loading) return (
    <div role="status" aria-label="Loading meal plan" className="container mx-auto px-4 sm:px-6 py-16 max-w-7xl space-y-4">
        <div className="dx-skeleton h-12 w-56 sm:w-72 max-w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="dx-skeleton h-80" />
            <div className="dx-skeleton h-80 lg:col-span-2" />
        </div>
        <p className="dx-help">Loading your meal plan…</p>
    </div>
  );

  return (
    <div className="container mx-auto px-4 md:px-6 py-8 md:py-12 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-8 sm:mb-12 gap-6 xl:gap-8">
        <div>
          <Link to="/plans" className="inline-flex items-center gap-2 min-h-[44px] text-muted hover:text-gold text-sm font-bold mb-2 group">
            <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" /> Back to meal plans
          </Link>
          <h1 className="text-3xl md:text-4xl font-serif font-bold text-white mb-2">
            {id ? 'Edit' : 'Start'} Food Plan
          </h1>
          <p className="dx-help mt-2">Choose how long the plan runs, your delivery days and times, and the dishes for each day.</p>
        </div>

        <div className="flex flex-wrap items-center gap-4 sm:gap-6 bg-white/[0.02] border border-white/5 p-5 sm:p-6 md:p-8 rounded-[1.75rem] sm:rounded-[2.5rem] backdrop-blur-3xl shadow-2xl w-full xl:w-auto">
            <div className="grid grid-cols-2 gap-4 sm:gap-8 w-full sm:w-auto sm:pr-8 sm:border-r border-white/5 min-w-0">
                <div>
                   <p className="text-[10px] font-black uppercase tracking-widest text-gold mb-1">Total Meals</p>
                   <p className="text-xl sm:text-2xl font-black text-white dx-break">{totalMeals()} <span className="text-sm text-muted">meals</span></p>
                </div>
                <div>
                   <p className="text-[10px] font-black uppercase tracking-widest text-gold mb-1">Total Price</p>
                   <p className="text-xl sm:text-2xl font-black text-white dx-break">Rs. {calculateFullTotal()}</p>
                </div>
            </div>
            <button
              onClick={handleSave}
              disabled={isSubmitting || selectedDays.length === 0}
              className="dx-btn-primary px-8 py-4 min-h-[52px] w-full sm:w-auto uppercase tracking-widest"
            >
              {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : <Check className="w-5 h-5" aria-hidden="true" />}
              {isSubmitting ? 'Saving…' : id ? 'Save changes' : 'Start plan'}
            </button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="dx-alert-error mb-6">
          <p className="flex-1">{loadError}</p>
          <button type="button" className="dx-btn-ghost shrink-0" onClick={() => { setLoadError(''); fetchProducts(); fetchRestaurantSchedule(); }}>
            Retry
          </button>
        </div>
      )}
      {formError && (
        <div role="alert" className="dx-alert-error mb-6"><p>{formError}</p></div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-12">
        {/* LEFT COLUMN: CONFIG */}
        <div className="lg:col-span-1 space-y-6 sm:space-y-8 min-w-0">
            {/* Step 1: Duration & Dates */}
            <section className="bg-white/[0.02] border border-white/5 p-5 sm:p-8 rounded-[1.75rem] sm:rounded-[2.5rem] backdrop-blur-xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-1 h-full bg-gold/20 group-hover:bg-gold transition-colors"></div>
              <div className="flex items-center gap-4 mb-6 sm:mb-8">
                <h2 className="text-xl font-serif font-black text-white uppercase tracking-tight">How long?</h2>
              </div>
              
              <div className="grid grid-cols-2 gap-3 mb-8 sm:mb-10">
                {durationOptions.map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={duration === opt.value}
                    onClick={() => setDuration(opt.value)}
                    className={`min-h-[44px] px-4 py-3 rounded-xl border text-sm font-bold transition-all ${
                      duration === opt.value ? 'bg-gold text-charcoal border-gold' : 'bg-white/5 border-white/10 text-muted hover:border-gold/40 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="space-y-6">
                  <div className="space-y-3">
                      <label htmlFor="plan-start-date" className="dx-label">Start date *</label>
                      <input
                        id="plan-start-date"
                        type="date"
                        min={new Date().toISOString().split('T')[0]}
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="dx-input [color-scheme:dark]"
                      />
                  </div>
                  <div className="space-y-3">
                      <span className="dx-label" id="plan-end-date-label">Ends on</span>
                      <div className="w-full bg-white/5 border border-white/5 rounded-2xl p-4 sm:p-5 text-muted font-bold flex items-center justify-between gap-3 min-h-[52px]">
                        <span className="text-sm" aria-labelledby="plan-end-date-label">{endDate || 'Choose a start date'}</span>
                        <CalendarDays className="w-4 h-4 text-white/10" />
                      </div>
                  </div>
              </div>
            </section>

            {/* Step 2: Day Selection */}
            <section className="bg-white/[0.02] border border-white/5 p-5 sm:p-8 rounded-[1.75rem] sm:rounded-[2.5rem] backdrop-blur-xl relative overflow-hidden group">
               <div className="flex items-center gap-4 mb-6 sm:mb-8">
                  <h2 className="text-xl font-serif font-black text-white uppercase tracking-tight">Days</h2>
               </div>
              
              <div className="flex flex-wrap gap-2">
                {days.map(d => {
                  const dayConfig = restaurantSchedule.find(sch => sch.day === d);
                  const isClosed = dayConfig && !dayConfig.isOpen;
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={selectedDays.includes(d)}
                      aria-label={isClosed ? `${d} (restaurant closed)` : d}
                      onClick={() => toggleDay(d)}
                      disabled={isClosed}
                      className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-bold transition-all relative ${
                        selectedDays.includes(d) 
                          ? 'bg-gold/10 text-gold border-gold' 
                          : isClosed
                            ? 'bg-white/[0.01] border-white/5 text-muted/50 cursor-not-allowed line-through'
                            : 'bg-white/5 border-white/10 text-muted hover:border-gold/40 hover:text-white'
                      }`}
                    >
                      {d}
                      {isClosed && (
                        <div className="absolute -top-1 -right-1">
                          <X className="w-3 h-3 text-red-500/40" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
              {selectedDays.length === 0 && (
                  <p className="text-sm text-muted mt-4">Select at least one delivery day to continue.</p>
              )}
            </section>
          </div>

        {/* RIGHT COLUMN: PER-DAY CONFIG */}
        <div className="lg:col-span-2 min-w-0">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <AnimatePresence>
                    {selectedDays.length === 0 ? (
                        <motion.div 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="col-span-full py-16 sm:py-32 px-4 text-center bg-white/[0.01] border border-dashed border-white/5 rounded-[2rem] sm:rounded-[3rem] flex flex-col items-center justify-center"
                        >
                            <Package className="w-14 h-14 text-gold/50 mb-5" aria-hidden="true" />
                            <h3 className="text-xl font-serif font-black text-white">Select delivery days to begin</h3><p className="dx-help mt-2 px-6">Then choose a time and dishes for each day.</p>
                        </motion.div>
                    ) : (
                        selectedDays.map(day => (
                        <motion.div
                            key={day}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            className="bg-white/[0.02] border border-white/5 rounded-[1.75rem] sm:rounded-[2.5rem] overflow-hidden backdrop-blur-xl flex flex-col min-w-0 hover:border-gold/30 transition-all group h-full shadow-lg"
                        >
                            <div className="p-5 sm:p-8 border-b border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/[0.01]">
                                <div>
                                    <h3 className="text-2xl font-serif font-black text-white">{day}</h3>
                                    {restaurantSchedule.find(d => d.day === day) && (
                                        <p className="text-sm text-muted mt-1">
                                            Open: {restaurantSchedule.find(d => d.day === day).openTime} - {restaurantSchedule.find(d => d.day === day).closeTime}
                                        </p>
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-3">
                                    <label htmlFor={`plan-time-${day}`} className="text-sm font-bold text-muted">Delivery time</label>
                                    <select
                                        id={`plan-time-${day}`}
                                        value={schedule[day]?.time}
                                        onChange={(e) => handleTimeChange(day, e.target.value)}
                                        className="dx-input w-full sm:w-auto flex-1 sm:flex-none min-h-[48px] text-gold font-bold cursor-pointer"
                                    >
                                        {getAvailableTimes(day).map(opt => (
                                            <option key={opt.value} value={opt.value} className="bg-charcoal text-white">{opt.label}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="p-5 sm:p-8 flex-grow flex flex-col min-w-0">
                            <div className="space-y-4 mb-8 flex-grow">
                                {schedule[day]?.items.length === 0 ? (
                                <div className="py-10 sm:py-12 px-4 text-center border-2 border-dashed border-white/5 rounded-[1.5rem] sm:rounded-[2rem] flex flex-col items-center justify-center h-full">
                                    <Plus className="w-8 h-8 text-gold/50 mb-3" aria-hidden="true" />
                                    <p className="text-sm text-muted">No dishes chosen for {day} yet</p>
                                </div>
                                ) : (
                                schedule[day]?.items.map(item => (
                                    <div key={item.itemKey} className="flex flex-wrap justify-between items-center gap-3 bg-black/20 p-3 sm:p-4 rounded-2xl border border-white/5 group/item hover:border-gold/20 transition-all">
                                    <div className="flex items-center gap-3 sm:gap-4 flex-1 min-w-[10rem]">
                                        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden shrink-0 border border-white/10 shadow-lg">
                                        <img src={item.image} alt="" className="w-full h-full object-cover" />
                                        </div>
                                        <div>
                                        <p className="text-white font-black text-sm leading-tight uppercase tracking-tight dx-break">{item.name}</p>
                                        <p className="text-sm text-muted mt-0.5">{item.size} · Rs. {item.price}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 sm:gap-4 ml-auto">
                                        <div className="flex items-center gap-1 sm:gap-3 bg-black/40 rounded-xl p-1.5 border border-white/5">
                                        <button type="button" aria-label={`Decrease quantity of ${item.name} on ${day}`} disabled={item.qty <= 1} onClick={() => updateQtyForDay(day, item.itemKey, -1)} className="dx-touch flex items-center justify-center rounded-lg text-white hover:bg-white/10 disabled:opacity-40"><Minus className="w-4 h-4" aria-hidden="true" /></button>
                                        <span aria-live="polite" className="text-sm font-black w-6 text-center text-white">{item.qty}</span>
                                        <button type="button" aria-label={`Increase quantity of ${item.name} on ${day}`} onClick={() => updateQtyForDay(day, item.itemKey, 1)} className="dx-touch flex items-center justify-center rounded-lg text-white hover:bg-white/10"><Plus className="w-4 h-4" aria-hidden="true" /></button>
                                        </div>
                                        <button type="button" aria-label={`Remove ${item.name} from ${day}`} onClick={() => removeItemFromDay(day, item.itemKey)} className="dx-touch flex items-center justify-center rounded-lg border border-error/30 text-error hover:bg-error/10">
                                        <X className="w-4 h-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                    </div>
                                ))
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={() => openMenuForDay(day)}
                                aria-label={`${schedule[day]?.items.length > 0 ? 'Edit' : 'Choose'} dishes for ${day}`}
                                className="dx-btn-ghost w-full py-4 uppercase tracking-widest"
                            >
                                <Edit3 className="w-4 h-4" aria-hidden="true" /> {schedule[day]?.items.length > 0 ? 'Edit dishes' : 'Choose dishes'}
                            </button>
                            </div>
                        </motion.div>
                        ))
                    )}
                </AnimatePresence>
            </div>
        </div>
      </div>

      {/* Menu Selection Modal */}
      <AnimatePresence>
        {showMenuModal && (
          <div className="dx-modal-backdrop z-[200] md:p-6 bg-black/90" onClick={() => setShowMenuModal(false)}>
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="plan-menu-title"
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 30 }}
              className="dx-card overflow-hidden max-w-6xl w-full h-[calc(100dvh-2rem)] sm:h-[90dvh] flex flex-col relative"
            >
              <div className="p-5 sm:p-10 md:p-14 border-b border-white/5 flex justify-between items-start sm:items-center gap-4 sticky top-0 bg-charcoal/80 backdrop-blur-md z-10">
                <div>
                  <h2 id="plan-menu-title" className="text-2xl sm:text-4xl font-serif font-black text-white mb-2 dx-break">Choose dishes for <span className="text-gold">{activeEditingDay}</span></h2>
                  <p className="dx-help">Delivery at {schedule[activeEditingDay]?.time}. Tap a size to add or remove that dish.</p>
                </div>
                <button
                  ref={menuCloseRef}
                  type="button"
                  onClick={() => setShowMenuModal(false)}
                  aria-label="Close dish selection"
                  className="dx-touch shrink-0 flex items-center justify-center bg-white/5 hover:bg-gold text-white hover:text-charcoal rounded-2xl transition-all border border-white/10"
                >
                  <X className="w-6 h-6" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-grow overflow-y-auto overscroll-contain p-4 sm:p-10 md:p-14 custom-scrollbar min-w-0">
                {products.filter(p => p.isAvailable).length === 0 ? (
                  <div className="dx-empty">
                    <h3 className="text-xl font-serif font-bold text-white mb-2">No dishes available</h3>
                    <p className="mb-5">{loadError || 'The menu is empty right now. Please try again later.'}</p>
                    <button type="button" className="dx-btn-primary" onClick={() => { setLoadError(''); fetchProducts(); }}>Retry</button>
                  </div>
                ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                  {products.filter(p => p.isAvailable).map(product => (
                    <div key={product._id} className="bg-white/[0.01] border border-white/5 rounded-[1.75rem] sm:rounded-[2.5rem] overflow-hidden flex flex-col group/prod min-w-0 hover:border-gold/20 transition-all">
                      <div className="h-44 sm:h-56 overflow-hidden relative">
                        <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-charcoal via-transparent to-transparent" />
                        <h4 className="absolute bottom-5 left-5 right-5 sm:bottom-6 sm:left-8 sm:right-8 text-white font-serif font-black text-xl sm:text-2xl leading-tight dx-break">{product.name}</h4>
                      </div>
                      
                      <div className="p-5 sm:p-8 space-y-6">
                        <div className="space-y-4">
                          <p className="dx-label">Sizes</p>
                          <div className="flex flex-col gap-2">
                            {(product.variants && product.variants.length > 0 ? product.variants : [{ name: 'Regular', price: product.price }]).map(v => {
                              const itemKey = `${product._id}-${v.name}`;
                              const isSelected = schedule[activeEditingDay]?.items.find(i => i.itemKey === itemKey);
                              return (
                                <button
                                  key={v.name}
                                  type="button"
                                  aria-pressed={Boolean(isSelected)}
                                  aria-label={`${isSelected ? 'Remove' : 'Add'} ${product.name} (${v.name}) ${isSelected ? 'from' : 'to'} ${activeEditingDay}`}
                                  onClick={() => toggleItemForDay(product, v.name, v.price)}
                                  className={`min-h-[48px] px-4 sm:px-5 py-3 rounded-xl border text-sm font-bold transition-all flex items-center justify-between gap-3 text-left ${
                                    isSelected ? 'bg-gold text-charcoal border-gold' : 'bg-black/20 border-white/10 text-muted hover:border-gold/40 hover:text-white'
                                  }`}
                                >
                                  <div className="flex items-center gap-3">
                                      <div className={`w-2 h-2 rounded-full ${isSelected ? 'bg-charcoal' : 'bg-gold'}`} />
                                      <span>{v.name}</span>
                                  </div>
                                  <div className="flex items-center gap-4">
                                      <span>Rs. {v.price}</span>
                                      {isSelected ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4 opacity-20 group-hover/v:opacity-100 transition-opacity" />}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                )}
              </div>

              <div className="p-4 sm:p-8 border-t border-white/5 bg-white/[0.01] flex flex-col sm:flex-row justify-between items-center gap-4 sm:gap-6 dx-safe-bottom">
                 <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
                     <div className="text-center">
                        <p className="text-[10px] font-black uppercase tracking-widest text-gold mb-1">Selected</p>
                        <p className="text-2xl font-black text-white">{schedule[activeEditingDay]?.items.length} <span className="text-sm text-muted">dishes</span></p>
                     </div>
                     <div className="w-px h-10 bg-white/5"></div>
                     <div className="text-center">
                        <p className="text-[10px] font-black uppercase tracking-widest text-gold mb-1">Daily Subtotal</p>
                        <p className="text-xl sm:text-2xl font-black text-white dx-break">Rs. {schedule[activeEditingDay]?.items.reduce((acc, i) => acc + (i.price * i.qty), 0)}</p>
                     </div>
                 </div>
                 <button
                   type="button"
                   onClick={() => setShowMenuModal(false)}
                   className="dx-btn-primary w-full sm:w-auto px-10 py-4 min-h-[52px] uppercase tracking-widest"
                 >
                   Done choosing dishes
                 </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Payment Confirmation Modal */}
      <AnimatePresence>
        {showPaymentModal && (
          <div className="dx-modal-backdrop z-[300] md:p-6 bg-black/95">
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="plan-payment-title"
              initial={{ opacity: 0, scale: 0.9, y: 50 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 50 }}
              className="dx-card dx-modal-panel border-gold/20 overflow-hidden max-w-lg w-full relative overflow-y-auto"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-gold to-transparent opacity-50"></div>
              
              <div className="p-6 sm:p-10 text-center">
                <div className="w-20 h-20 sm:w-24 sm:h-24 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-6 sm:mb-8 border border-gold/20 shadow-[0_0_40px_rgba(212,175,55,0.1)]">
                   <ShoppingCart className="w-10 h-10 text-gold" />
                </div>
                
                <h2 id="plan-payment-title" className="text-3xl font-serif font-black text-white mb-4">Confirm payment</h2>
                <p className="dx-help mb-8">
                  Your meal plan is saved. Confirm payment of{' '}
                  <span className="text-gold font-black">Rs. {calculateFullTotal().toLocaleString()}</span>{' '}
                  to start your deliveries, or pay later from the meal plans page.
                </p>

                <div className="bg-white/[0.03] border border-white/5 rounded-2xl p-5 sm:p-6 mb-8 sm:mb-10 space-y-4 text-left">
                   <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1 text-sm">
                      <span className="text-muted">Plan length</span>
                      <span className="text-white">{durationOptions.find(o => o.value === duration).label}</span>
                   </div>
                   <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1 text-[11px] font-black uppercase tracking-wide">
                      <span className="text-muted">Start date</span>
                      <span className="text-white">{startDate}</span>
                   </div>
                   <div className="h-px bg-white/5 w-full"></div>
                   <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1">
                      <span className="text-sm font-bold text-white">Total due</span>
                      <span className="text-xl font-black text-gold">Rs. {calculateFullTotal()}</span>
                   </div>
                </div>

                <div className="grid grid-cols-1 gap-4">
                  <button
                    ref={paymentCloseRef}
                    type="button"
                    onClick={handlePaymentSuccess}
                    disabled={isActivating}
                    className="dx-btn-primary w-full py-4 uppercase tracking-widest"
                  >
                    {isActivating ? (
                      <><Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> Confirming payment…</>
                    ) : (
                      'Confirm and pay now'
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPaymentModal(false);
                      navigate('/plans');
                    }}
                    disabled={isActivating}
                    className="dx-btn-ghost w-full py-4 uppercase tracking-widest"
                  >
                    Pay later
                  </button>
                </div>
                
                <p className="dx-help mt-6 flex items-center justify-center gap-2">
                   <Check className="w-4 h-4 text-success" aria-hidden="true" />
                   You can pause or stop this plan at any time.
                </p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default PlanEditor;
