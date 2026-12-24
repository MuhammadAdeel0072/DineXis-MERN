import React, { useState, useEffect } from 'react';
import api, { socket } from '../services/api';
import { ShoppingBag, DollarSign, Users, TrendingUp, Calendar, Pause, AlertCircle } from 'lucide-react';
import { motion } from 'framer-motion';
import { BrandLogo } from '../components/BrandingUtils';

const Dashboard = () => {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchStats = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/analytics/dashboard');
      setStats(data);
      setError('');
    } catch (err) {
      console.error('Failed to fetch stats', err);
      // Keep any previously loaded stats; only blank the page on first load.
      setError(err.response?.data?.message || 'Could not load dashboard statistics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  useEffect(() => {
    let debounceTimer = null;

    const handleUpdate = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchStats();
      }, 500);
    };

    socket.on('orderUpdate', handleUpdate);
    socket.on('incomingOrder', handleUpdate);
    socket.on('reservationUpdated', handleUpdate);
    socket.on('subscription_updated', handleUpdate);
    socket.on('subscription_created', handleUpdate);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      socket.off('orderUpdate', handleUpdate);
      socket.off('incomingOrder', handleUpdate);
      socket.off('reservationUpdated', handleUpdate);
      socket.off('subscription_updated', handleUpdate);
      socket.off('subscription_created', handleUpdate);
    };
  }, []);

  if (loading && !stats) return (
    <div role="status" aria-label="Loading dashboard" className="space-y-6">
      <div className="dx-skeleton h-16 w-64 max-w-full" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-8">
        {[0, 1, 2, 3].map((i) => <div key={i} className="dx-skeleton h-32 md:h-40" />)}
      </div>
      <span className="sr-only">Loading dashboard…</span>
    </div>
  );

  if (error && !stats) return (
    <div className="dx-alert-error" role="alert">
      <AlertCircle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
      <p className="flex-1 min-w-0">{error}</p>
      <button type="button" onClick={fetchStats} className="dx-btn-ghost shrink-0">Retry</button>
    </div>
  );

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.1 }
    }
  };

  const itemVariants = {
    hidden: { y: 20, opacity: 0 },
    visible: { y: 0, opacity: 1 }
  };

  const mainCards = [
    { title: 'Total Revenue', value: `Rs. ${((stats?.totalSales || 0) + (stats?.subscriptionStats?.revenue || 0)).toLocaleString()}`, icon: DollarSign, color: 'text-gold' },
    { title: 'Total Users', value: stats?.totalUsers || 0, icon: Users, color: 'text-blue-400' },
    { title: 'Active Plans', value: stats?.subscriptionStats?.active || 0, icon: Calendar, color: 'text-green-400' },
    { title: 'Orders Today', value: stats?.orderStats?.find(s => s._id === 'placed')?.count || 0, icon: ShoppingBag, color: 'text-orange-400' },
  ];

  const subCards = [
    { title: 'Active Plans', value: stats?.subscriptionStats?.active || 0, icon: Calendar, color: 'text-green-400' },
    { title: 'Paused Plans', value: stats?.subscriptionStats?.paused || 0, icon: Pause, color: 'text-orange-400' },
    { title: 'Ending Soon', value: stats?.subscriptionStats?.expiring || 0, icon: AlertCircle, color: 'text-crimson' },
    { title: 'Plan Sales', value: `Rs. ${stats?.subscriptionStats?.revenue?.toLocaleString() || 0}`, icon: DollarSign, color: 'text-gold' },
  ];

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-6 md:space-y-10"
    >
      {error && (
        <div className="dx-alert-error" role="alert">
          <AlertCircle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
          <p className="flex-1 min-w-0">{error} Showing the last loaded figures.</p>
          <button type="button" onClick={fetchStats} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      )}

      <header>
        <BrandLogo size="lg" className="mb-2" />
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Restaurant <span className="text-gold">Dashboard</span></h1>
        <p className="text-muted mt-2 text-sm">Today’s sales, orders and meal-plan overview.</p>
      </header>

      {/* Main Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-8">
        {mainCards.map((card, idx) => (
          <motion.div
            key={idx}
            variants={itemVariants}
            className="glass p-5 md:p-8 rounded-2xl border border-white/5 flex flex-col justify-between min-h-32 md:h-40 hover:border-gold/30 transition-all duration-500 group min-w-0"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted text-xs font-bold uppercase tracking-widest min-w-0 break-words">{card.title}</span>
              <card.icon aria-hidden="true" className={`w-5 h-5 shrink-0 ${card.color} opacity-70 group-hover:scale-110 transition-transform`} />
            </div>
            <p className="text-2xl md:text-3xl font-bold font-sans text-soft-white mt-4 break-words">{card.value}</p>
          </motion.div>
        ))}
      </div>

      {/* Subscription Insights Section */}
      <section className="space-y-6">
        <div className="flex items-center gap-4">
          <div className="h-px bg-white/5 flex-1"></div>
          <h2 className="text-xs font-black uppercase tracking-[0.2em] sm:tracking-[0.3em] text-gold text-center break-words">Meal plan overview</h2>
          <div className="h-px bg-white/5 flex-1"></div>
        </div>
        
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          {subCards.map((card, idx) => (
            <motion.div
              key={idx}
              variants={itemVariants}
              className="bg-white/5 p-3 sm:p-4 md:p-6 rounded-2xl border border-white/5 flex items-center gap-3 md:gap-4 hover:border-white/10 transition-all min-w-0"
            >
              <div className={`p-2.5 sm:p-3 shrink-0 rounded-xl bg-white/5 ${card.color}`}>
                <card.icon className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-muted text-[10px] sm:text-xs font-black uppercase tracking-wider sm:tracking-widest break-words">{card.title}</p>
                <p className="text-base sm:text-lg md:text-xl font-bold text-soft-white break-words">{card.value}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-10">
        <motion.div variants={itemVariants} className="glass p-5 md:p-8 rounded-3xl border border-white/5 relative overflow-hidden group min-w-0">
          <div className="absolute top-0 right-0 w-32 h-32 bg-gold/5 blur-3xl rounded-full -mr-16 -mt-16"></div>
          <h2 className="text-lg md:text-xl font-serif font-bold text-gold mb-6 md:mb-8 flex items-center gap-3">
            <div className="w-1 h-6 bg-gold rounded-full"></div>
            Popular Items
          </h2>
          <div className="space-y-6">
            {!stats?.popularItems?.length && (
              <p className="dx-empty !py-8">No items sold yet. Best sellers will appear here once orders come in.</p>
            )}
            {stats?.popularItems?.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3 group/item">
                <span className="text-soft-white/70 group-hover/item:text-soft-white transition-colors min-w-0 break-words">{item._id}</span>
                <div className="flex items-center gap-2 sm:gap-4 shrink-0">
                  <div className="h-1.5 w-10 sm:w-24 bg-white/5 rounded-full overflow-hidden" aria-hidden="true">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${stats.popularItems[0].totalSold ? (item.totalSold / stats.popularItems[0].totalSold) * 100 : 0}%` }}
                      transition={{ duration: 1, delay: 0.5 }}
                      className="h-full bg-gold/40"
                    />
                  </div>
                  <span className="font-bold text-gold text-sm whitespace-nowrap">{item.totalSold} sold</span>
                </div>
              </div>
            ))}
          </div>
        </motion.div>

        <motion.div variants={itemVariants} className="glass p-5 md:p-8 rounded-3xl border border-white/5 relative overflow-hidden min-w-0">
          <h2 className="text-lg md:text-xl font-serif font-bold text-gold mb-6 md:mb-8 flex items-center gap-3">
            <div className="w-1 h-6 bg-gold rounded-full"></div>
            Order Statistics
          </h2>
          <div className="space-y-6">
            {!stats?.orderStats?.length && (
              <p className="dx-empty !py-8">No orders recorded yet. Order totals by status will appear here.</p>
            )}
            {stats?.orderStats?.map((stat, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-2 h-2 rounded-full bg-gold/40"></div>
                  <span className="capitalize text-soft-white/70 break-words">{String(stat._id ?? 'unknown').replace(/-/g, ' ')}</span>
                </div>
                <span className="font-bold text-soft-white px-3 py-1 bg-white/5 rounded-lg text-sm shrink-0">{stat.count}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
};

export default Dashboard;
