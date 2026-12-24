import React, { useState, useEffect, useCallback } from 'react';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';
import { motion } from 'framer-motion';
import {
  Calendar, Save, RefreshCw, Power, Users, Search,
  Mail, Package, User
} from 'lucide-react';

const STATUS_LABELS = {
  ACTIVE: 'Active', PAUSED: 'Paused', CANCELLED: 'Cancelled',
  COMPLETED: 'Completed', EXPIRED: 'Expired', PENDING: 'Pending payment'
};
const STATUS_BADGES = {
  ACTIVE: 'dx-badge dx-badge-success', PAUSED: 'dx-badge dx-badge-warning',
  CANCELLED: 'dx-badge dx-badge-error', COMPLETED: 'dx-badge dx-badge-info',
  EXPIRED: 'dx-badge', PENDING: 'dx-badge dx-badge-gold'
};

const MealSchedule = () => {
  const [schedule, setSchedule] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [timeErrors, setTimeErrors] = useState({});
  const [searchTerm, setSearchTerm] = useState('');

  const fetchData = useCallback(async () => {
    setLoadError('');
    const [scheduleRes, subRes] = await Promise.allSettled([
      api.get('/schedule'),
      api.get('/admin/subscriptions')
    ]);
    if (scheduleRes.status === 'fulfilled') {
      setSchedule(Array.isArray(scheduleRes.value.data) ? scheduleRes.value.data : []);
      setDirty(false);
    }
    if (subRes.status === 'fulfilled') {
      setSubscriptions(Array.isArray(subRes.value.data) ? subRes.value.data : []);
    }
    if (scheduleRes.status === 'rejected' || subRes.status === 'rejected') {
      setLoadError('Some information could not be loaded. Check your connection and try again.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
    const onCreated = (newSub) => setSubscriptions((prev) => [newSub, ...prev]);
    socket.on('subscription_created', onCreated);
    return () => socket.off('subscription_created', onCreated);
  }, [fetchData]);

  const handleToggle = (id) => {
    setSchedule((prev) => prev.map((day) =>
      day._id === id ? { ...day, isOpen: !day.isOpen } : day
    ));
    setDirty(true);
  };

  const handleTimeChange = (id, field, value) => {
    setSchedule((prev) => prev.map((day) =>
      day._id === id ? { ...day, [field]: value } : day
    ));
    setDirty(true);
    setTimeErrors((prev) => ({ ...prev, [`${id}-${field}`]: undefined }));
  };

  const handleSave = async () => {
    if (saving) return;
    const errors = {};
    for (const day of schedule) {
      if (!day.isOpen) continue;
      if (!day.openTime) errors[`${day._id}-openTime`] = `Set an opening time for ${day.day}, or mark the day closed.`;
      if (!day.closeTime) errors[`${day._id}-closeTime`] = `Set a closing time for ${day.day}, or mark the day closed.`;
    }
    setTimeErrors(errors);
    if (Object.keys(errors).length) {
      toast.error('Please set opening and closing times for every open day.');
      return;
    }
    if (!schedule.some((d) => d.isOpen)) {
      toast.error('At least one day must be open.');
      return;
    }

    setSaving(true);
    try {
      const { data } = await api.put('/schedule', { weeklySchedule: schedule });
      if (Array.isArray(data)) setSchedule(data);
      setDirty(false);
      toast.success('Opening hours saved. Customers will see the new schedule.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Opening hours could not be saved. Your changes are kept — try again.');
    } finally {
      setSaving(false);
    }
  };

  const subName = (sub) =>
    sub.customerName || [sub.user?.firstName, sub.user?.lastName].filter(Boolean).join(' ') || 'Customer';
  const subEmail = (sub) => sub.email || sub.user?.email || '';

  const filteredSubs = subscriptions.filter((sub) =>
    subName(sub).toLowerCase().includes(searchTerm.toLowerCase()) ||
    subEmail(sub).toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return (
    <div role="status" aria-label="Loading meal schedule" className="space-y-6">
      <div className="dx-skeleton h-16 w-72 max-w-full" />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="dx-skeleton h-96" />
        <div className="dx-skeleton h-96" />
      </div>
      <span className="sr-only">Loading meal schedule…</span>
    </div>
  );

  return (
    <div className="space-y-6 md:space-y-10">
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 lg:gap-6">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">
            Meal <span className="text-gold">Schedule</span>
          </h1>
          <p className="text-muted mt-2 text-sm">Set opening hours and see customers on meal plans.</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          {dirty && (
            <button type="button" onClick={fetchData} disabled={saving} className="dx-btn-ghost">
              Discard changes
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !dirty}
            aria-busy={saving || undefined}
            className="dx-btn-primary !px-8"
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
            {saving ? 'Saving…' : dirty ? 'Save opening hours' : 'Opening hours saved'}
          </button>
        </div>
      </header>

      {loadError && (
        <div className="dx-alert-error" role="alert">
          <p className="flex-1 text-sm">{loadError}</p>
          <button type="button" onClick={fetchData} className="dx-btn-ghost shrink-0">
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-10">
        <section aria-labelledby="weekly-schedule-heading" className="xl:col-span-5 space-y-6 min-w-0">
          <div className="flex items-center gap-3">
            <Calendar className="w-5 h-5 text-gold" aria-hidden="true" />
            <h2 id="weekly-schedule-heading" className="text-xs sm:text-sm font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] text-soft-white break-words">Weekly opening hours</h2>
          </div>

          {schedule.length === 0 ? (
            <div className="dx-empty glass rounded-3xl border border-white/5">
              <p className="font-bold text-soft-white">No schedule loaded</p>
              <p className="text-sm mt-2">Use “Try again” above to reload the weekly schedule.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {schedule.map((day) => (
                <div
                  key={day._id}
                  className={`glass p-4 sm:p-6 rounded-3xl border transition-all ${day.isOpen ? 'border-white/10' : 'border-white/5'}`}
                >
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => handleToggle(day._id)}
                        aria-pressed={Boolean(day.isOpen)}
                        aria-label={`${day.day}: ${day.isOpen ? 'open' : 'closed'}. Activate to mark ${day.isOpen ? 'closed' : 'open'}.`}
                        className={`dx-touch inline-flex items-center justify-center rounded-xl transition-all ${day.isOpen ? 'bg-gold/20 text-gold border border-gold/30' : 'bg-white/5 text-muted border border-white/10'}`}
                      >
                        <Power className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <h3 className="font-serif font-bold text-lg text-soft-white">{day.day}</h3>
                    </div>
                    <span className={day.isOpen ? 'dx-badge dx-badge-success' : 'dx-badge dx-badge-error'}>
                      {day.isOpen ? 'Open' : 'Closed'}
                    </span>
                  </div>

                  {day.isOpen && (
                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-4 mt-4">
                      {[
                        { field: 'openTime', label: 'Opens at' },
                        { field: 'closeTime', label: 'Closes at' }
                      ].map(({ field, label }) => {
                        const error = timeErrors[`${day._id}-${field}`];
                        const inputId = `schedule-${day._id}-${field}`;
                        return (
                          <div key={field} className="space-y-2">
                            <label htmlFor={inputId} className="dx-label !mb-0 ml-1">
                              {label} <span className="text-error normal-case tracking-normal">*<span className="sr-only"> (required)</span></span>
                            </label>
                            <input
                              id={inputId}
                              type="time"
                              required
                              value={day[field] || ''}
                              aria-invalid={error ? true : undefined}
                              aria-describedby={error ? `${inputId}-error` : undefined}
                              onChange={(e) => handleTimeChange(day._id, field, e.target.value)}
                              className={`dx-input [color-scheme:dark] ${error ? '!border-error/60' : ''}`}
                            />
                            {error && <p id={`${inputId}-error`} role="alert" className="text-xs font-semibold text-error">{error}</p>}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
              <p className="text-xs text-muted">Closing after midnight is fine — for example, closes at 02:00. Changes apply when you save.</p>
            </div>
          )}
        </section>

        <section aria-labelledby="subscribers-heading" className="xl:col-span-7 space-y-6 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Users className="w-5 h-5 text-gold" aria-hidden="true" />
              <h2 id="subscribers-heading" className="text-xs sm:text-sm font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] text-soft-white break-words">Customers on meal plans</h2>
            </div>
            <div className="relative w-full sm:w-72 max-w-full shrink-0">
              <label htmlFor="subscriber-search" className="sr-only">Search customers by name or email</label>
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gold" aria-hidden="true" />
              <input
                id="subscriber-search"
                type="search"
                placeholder="Search name or email…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="dx-input !pl-12 !rounded-2xl"
              />
            </div>
          </div>

          <div className="space-y-3 xl:max-h-[800px] xl:overflow-y-auto xl:pr-1 xl:overscroll-contain">
            {filteredSubs.length === 0 ? (
              <div className="dx-empty glass rounded-[2.5rem] border border-white/5">
                <User className="w-10 h-10 text-muted mx-auto mb-4" aria-hidden="true" />
                <p className="font-bold text-soft-white">{searchTerm ? 'No customers match your search' : 'No meal-plan customers yet'}</p>
                <p className="text-sm mt-2">
                  {searchTerm
                    ? 'Try a different name or email.'
                    : 'When customers buy a meal plan, they will be listed here.'}
                </p>
                {searchTerm && (
                  <button type="button" onClick={() => setSearchTerm('')} className="dx-btn-ghost mt-5">
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              filteredSubs.map((sub, idx) => (
                <motion.div
                  key={sub._id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(idx, 8) * 0.05 }}
                  className="glass p-4 sm:p-6 rounded-[2rem] border border-white/5 hover:border-gold/20 transition-all flex flex-wrap items-center gap-3 sm:gap-6"
                >
                  <div className="w-11 h-11 sm:w-14 sm:h-14 shrink-0 rounded-2xl bg-gold/5 flex items-center justify-center border border-gold/10">
                    <User className="w-6 h-6 text-gold" aria-hidden="true" />
                  </div>

                  <div className="flex-1 min-w-0 basis-40">
                    <h3 className="text-soft-white font-serif font-bold text-lg mb-1 break-words">{subName(sub)}</h3>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted font-semibold">
                      {subEmail(sub) && (
                        <span className="flex items-center gap-1.5 break-all"><Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {subEmail(sub)}</span>
                      )}
                      {sub.duration && (
                        <span className="flex items-center gap-1.5"><Package className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {sub.duration} plan</span>
                      )}
                    </div>
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <span className={STATUS_BADGES[sub.status] || 'dx-badge'}>
                      {STATUS_LABELS[sub.status] || sub.status || 'Unknown'}
                    </span>
                    {sub.createdAt && (
                      <p className="text-xs text-muted mt-2">Since {new Date(sub.createdAt).toLocaleDateString()}</p>
                    )}
                  </div>
                </motion.div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default MealSchedule;
