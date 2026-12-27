import { useState, useEffect, useRef, useCallback } from 'react';
import { getKitchenStats } from '../services/api';
import socket from '../services/socket';
import { motion } from 'framer-motion';
import {
    ShoppingBag,
    Flame,
    AlertTriangle,
    Activity,
    Utensils,
    Timer
} from 'lucide-react';
import { BrandLogo } from '../components/BrandingUtils';

const Dashboard = () => {
    const [stats, setStats] = useState({
        totalToday: 0,
        pending: 0,
        preparing: 0,
        ready: 0,
        delayed: 0,
        avgPrepTime: 0
    });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const isFetchingRef = useRef(false);
    const loadedRef = useRef(false);

    const fetchStats = useCallback(async () => {
        if (isFetchingRef.current) return;
        isFetchingRef.current = true;
        try {
            setError(null);
            const data = await getKitchenStats();
            loadedRef.current = true;
            if (data) {
                setStats({
                    totalToday: data.totalToday ?? 0,
                    pending: data.pending ?? 0,
                    preparing: data.preparing ?? 0,
                    ready: data.ready ?? 0,
                    delayed: data.delayed ?? 0,
                    avgPrepTime: data.avgPrepTime ?? 0
                });
            }
        } catch (error) {
            console.error('Failed to fetch stats', error);
            if (!loadedRef.current) {
                setError('Failed to fetch stats');
            }
        } finally {
            setLoading(false);
            isFetchingRef.current = false;
        }
    }, []);

    useEffect(() => {
        fetchStats();
    }, [fetchStats]);

    useEffect(() => {
        if (socket) {
            let debounceTimer = null;

            const handleUpdate = () => {
                if (debounceTimer) clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => {
                    fetchStats();
                }, 500);
            };

            socket.on('orderUpdate', handleUpdate);
            socket.on('orderUpdated', handleUpdate);
            socket.on('newOrder', handleUpdate);
            socket.on('NEW_ORDER', handleUpdate);

            return () => {
                if (debounceTimer) clearTimeout(debounceTimer);
                socket.off('orderUpdate', handleUpdate);
                socket.off('orderUpdated', handleUpdate);
                socket.off('newOrder', handleUpdate);
                socket.off('NEW_ORDER', handleUpdate);
            };
        }
    }, [fetchStats]);

    if (loading) return (
        <div role="status" aria-label="Loading kitchen statistics" className="space-y-6">
            <div className="dx-skeleton h-16 w-64 max-w-full" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {[0,1,2,3].map(i => <div key={i} className="dx-skeleton h-36" />)}
            </div>
        </div>
    );

    // Error was captured in state but never rendered — dashboard silently showed zeros.
    if (error) return (
        <div className="dx-alert-error" role="alert">
            <AlertTriangle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
            <div className="space-y-3">
                <p className="font-bold">Could not load kitchen statistics.</p>
                <p className="text-sm text-muted">Check the connection, then retry. Orders already on screen elsewhere are unaffected.</p>
                <button type="button" className="dx-btn dx-btn-primary" onClick={() => { setLoading(true); fetchStats(); }}>Retry</button>
            </div>
        </div>
    );

    const cards = [
        { title: 'Total Orders', value: stats.totalToday, icon: ShoppingBag, color: 'text-gold' },
        { title: 'Active Cooking', value: stats.preparing, icon: Flame, color: 'text-blue-400' },
        { title: 'Late Orders', value: stats.delayed, icon: AlertTriangle, color: stats.delayed > 0 ? 'text-crimson' : 'text-soft-white/20' },
        { title: 'Avg Prep Time', value: `${stats.avgPrepTime}m`, icon: Timer, color: 'text-green-400' },
    ];

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="space-y-6 md:space-y-10"
        >
            <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="sr-only">Kitchen dashboard</h1>
                    <BrandLogo size="lg" className="mb-2" />
                    <p className="text-muted text-sm">Kitchen overview</p>
                </div>
                <span className="dx-badge dx-badge-gold">Today at a glance</span>
            </header>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-8">
                {cards.map((card, idx) => (
                    <div
                        key={idx}
                        className={`glass p-4 sm:p-5 md:p-8 rounded-3xl border flex flex-col justify-between min-h-28 sm:min-h-32 md:h-44 min-w-0 transition-all duration-500 group relative overflow-hidden ${card.title === 'Late Orders' && stats.delayed > 0 ? 'border-crimson/30 shadow-[0_0_40px_rgba(220,38,38,0.1)]' : 'border-white/5'
                            }`}
                    >
                        <div className="flex items-center justify-between relative z-10">
                            <span className="text-muted text-[11px] sm:text-xs font-bold uppercase tracking-wide break-words min-w-0">{card.title}</span>
                            <card.icon className={`${card.color} w-5 h-5 shrink-0`} />
                        </div>
                        <p className={`text-3xl sm:text-4xl font-bold font-sans mt-4 break-words relative z-10 ${card.title === 'Late Orders' && stats.delayed > 0 ? 'text-crimson' : 'text-white'}`}>{card.value}</p>
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-10">
                <div className="glass p-4 sm:p-5 md:p-8 rounded-3xl sm:rounded-[2.5rem] border border-white/5 relative overflow-hidden min-w-0">
                    <h2 className="text-lg md:text-xl font-serif font-bold text-gold mb-6 md:mb-10 flex items-center gap-3 px-2">
                        <Activity className="w-5 h-5" />
                        Orders by stage
                    </h2>
                    <div className="space-y-6 sm:space-y-8 sm:px-2">
                        {[
                            { label: 'Pending', count: stats.pending, color: 'bg-gold' },
                            { label: 'Preparing', count: stats.preparing, color: 'bg-blue-400' },
                            { label: 'Ready', count: stats.ready, color: 'bg-green-400' }
                        ].map((stat, idx) => (
                            <div key={idx} className="flex flex-col gap-3">
                                <div className="flex justify-between items-end">
                                    <span className="text-soft-white/60 text-xs font-bold uppercase tracking-widest">{stat.label}</span>
                                    <span className="font-sans font-black text-xl text-white">{stat.count}</span>
                                </div>
                                <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden border border-white/5 p-[1px]" role="progressbar" aria-label={`${stat.label} orders`} aria-valuemin={0} aria-valuemax={Math.max(stats.totalToday || (stats.pending + stats.preparing + stats.ready), 1)} aria-valuenow={stat.count}>
                                    <motion.div
                                        initial={{ width: 0 }}
                                        animate={{ width: `${(stat.count / Math.max(stats.totalToday || (stats.pending + stats.preparing + stats.ready), 1)) * 100}%` }}
                                        transition={{ duration: 1.5 }}
                                        className={`h-full ${stat.color} rounded-full`}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="glass p-4 sm:p-5 md:p-8 rounded-3xl sm:rounded-[2.5rem] border border-white/5 relative overflow-hidden min-w-0">
                    <h2 className="text-xl font-serif font-bold text-gold mb-8 flex items-center gap-3">
                        <Utensils className="w-5 h-5" />
                        Late orders
                    </h2>
                    <div className="space-y-6">
                        <div className={`p-4 sm:p-6 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${stats.delayed > 0 ? 'bg-crimson/5 border-crimson/20' : 'bg-white/5 border-white/5'}`}>
                            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                                <AlertTriangle className={stats.delayed > 0 ? 'text-crimson' : 'text-white/20'} />
                                <div>
                                    <p className="text-sm font-bold text-white tracking-tight">Late order status</p>
                                    <p className="text-sm text-muted">{stats.delayed > 0 ? `${stats.delayed} order${stats.delayed === 1 ? '' : 's'} running late` : 'No orders running late'}</p>
                                </div>
                            </div>
                            <span className={`text-lg sm:text-xl font-black break-words ${stats.delayed > 0 ? 'text-crimson' : 'text-green-500'}`}>
                                {stats.delayed > 0 ? 'Needs attention' : 'On track'}
                            </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3 sm:gap-4">
                            {[
                                { title: 'Pending Orders', val: stats.pending },
                                { title: 'Ready Orders', val: stats.ready }
                            ].map((h, i) => (
                                <div key={i} className="p-4 sm:p-5 rounded-2xl bg-white/5 border border-white/5 min-w-0">
                                    <p className="text-xs font-bold text-muted uppercase tracking-wide mb-2">{h.title}</p>
                                    <p className="text-xl font-bold text-soft-white tracking-tighter">{h.val}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </motion.div>
    );
};

export default Dashboard;
