import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import socket, { joinKitchen } from "../services/socket";
import api from "../services/api";
import { useAuth } from "./AuthContext";
import { useAlertContext } from "./AlertContext";
import soundService from "../services/soundService";

const OrderContext = createContext();

const REFRESH_MS = 10000; // live updates may be unavailable, so always ask too
const RING_MS = 5000;
const WAITING = ['PENDING', 'RECEIVED'];
const COOKING = ['PREPARING', 'COOKED', 'PACKED'];
const SEEN_KEY = 'chefSeenOrders';

const nameOf = (order) => `#${order.orderNumber || order._id.slice(-6).toUpperCase()}`;
const isPriority = (order) => ['urgent', 'vip'].includes(order.priority?.toLowerCase());

const readList = () => {
    try {
        const list = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
};
const readSettings = () => {
    try {
        return { sound: true, notifications: true, ...JSON.parse(localStorage.getItem('chefSettings') || '{}') };
    } catch {
        return { sound: true, notifications: true };
    }
};

export const useOrderContext = () => {
    const context = useContext(OrderContext);
    if (!context) {
        throw new Error("useOrderContext must be used within an OrderProvider");
    }
    return context;
};

export const OrderProvider = ({ children }) => {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [offline, setOffline] = useState(false);
    const [seen, setSeen] = useState(readList);
    const [soundBlocked, setSoundBlocked] = useState(false);
    const { isLoaded, isSignedIn } = useAuth();
    const { addAlert } = useAlertContext();

    const loadedOnce = useRef(false);
    const latest = useRef(0);
    const previous = useRef(new Map());

    const fetchOrders = useCallback(async () => {
        const request = ++latest.current;
        try {
            const { data } = await api.get('/chef/orders');
            if (request !== latest.current) return; // a newer answer is coming
            setOrders(data || []);
            loadedOnce.current = true;
            setError(null);
            setOffline(false);
        } catch (err) {
            if (request !== latest.current) return;
            if (loadedOnce.current) setOffline(true); // keep showing the last known orders
            else setError(err.response?.data?.message || 'Could not load orders. Please check your connection.');
        } finally {
            if (request === latest.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!isLoaded || !isSignedIn) return undefined;
        fetchOrders();
        joinKitchen();
        const timer = setInterval(fetchOrders, REFRESH_MS);

        const onVisible = () => { if (document.visibilityState === 'visible') fetchOrders(); };
        document.addEventListener('visibilitychange', onVisible);
        const onConnect = () => { joinKitchen(); fetchOrders(); };
        const events = ['orderUpdate', 'newOrder', 'NEW_ORDER', 'orderDispatchReady'];
        events.forEach((event) => socket?.on(event, fetchOrders));
        socket?.on('connect', onConnect);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
            events.forEach((event) => socket?.off(event, fetchOrders));
            socket?.off('connect', onConnect);
        };
    }, [isLoaded, isSignedIn, fetchOrders]);

    // Entries for the alerts page.
    useEffect(() => {
        if (!loadedOnce.current) return;
        const now = new Map(orders.map((order) => [order._id, order]));
        orders.forEach((order) => {
            if (!WAITING.includes(order.status)) return;
            addAlert({ id: `new-${order._id}`, type: 'new-order', title: 'New order', message: `Order ${nameOf(order)} is waiting.`, priority: order.priority || 'normal' });
            if (Date.now() - new Date(order.createdAt).getTime() > 10 * 60000) {
                addAlert({ id: `late-${order._id}`, type: 'delayed', title: 'Order is waiting too long', message: `Order ${nameOf(order)} has not been started for 10 minutes.`, priority: 'urgent' });
            }
        });
        const gone = [...previous.current.values()].filter((order) => !now.has(order._id) && [...WAITING, ...COOKING].includes(order.status));
        previous.current = now;
        gone.forEach(async (order) => {
            try {
                const { data } = await api.get(`/chef/orders/${order._id}`);
                if (data.status === 'CANCELLED') {
                    addAlert({ id: `cancelled-${order._id}`, type: 'cancelled', title: 'Order cancelled', message: `Stop work on order ${nameOf(order)}. ${data.cancelReason || ''}`, priority: 'urgent' });
                    if (readSettings().sound) soundService.playAlert();
                }
            } catch (err) {
                console.error('Could not check a missing order', err);
            }
        });
    }, [orders, addAlert]);

    // New orders ring until someone says they have seen them.
    const newOrders = orders.filter((order) => WAITING.includes(order.status) && !seen.includes(order._id));
    const ringing = newOrders.length > 0;

    useEffect(() => {
        if (!ringing) return undefined;
        const ring = async () => {
            if (!readSettings().sound) return setSoundBlocked(false);
            return setSoundBlocked(!(await soundService.playNewOrder()));
        };
        ring();
        const timer = setInterval(ring, RING_MS);
        return () => clearInterval(timer);
    }, [ringing]);

    const acknowledge = () => {
        const list = [...seen, ...newOrders.map((order) => order._id)].slice(-300);
        localStorage.setItem(SEEN_KEY, JSON.stringify(list));
        setSeen(list);
        soundService.unlock();
    };

    const turnOnSound = async () => setSoundBlocked(!(await soundService.playNewOrder()));

    const value = {
        orders,
        loading,
        error,
        offline,
        newOrders,
        acknowledge,
        soundBlocked: ringing && soundBlocked,
        turnOnSound,
        refreshOrders: fetchOrders,
        stats: {
            active: orders.filter((o) => [...WAITING, 'PREPARING'].includes(o.status)).length,
            ready: orders.filter((o) => ['READY_FOR_DELIVERY', 'COOKED', 'PACKED'].includes(o.status)).length
        }
    };

    return (
        <OrderContext.Provider value={value}>
            {ringing && (
                <div role="alert" className="fixed inset-x-0 top-0 z-[70] bg-gold text-charcoal px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] flex flex-wrap items-center justify-center gap-3 shadow-2xl">
                    <p className="font-black min-w-0 break-words">
                        {newOrders.length === 1 ? 'New order ' : `${newOrders.length} new orders: `}
                        {newOrders.slice(0, 5).map(nameOf).join(', ')}
                        {newOrders.some(isPriority) && ' (urgent)'}
                        {newOrders.some((o) => o.specialInstructions || o.orderItems?.some((i) => i.notes)) && ' · has customer notes'}
                    </p>
                    {soundBlocked && <button type="button" onClick={turnOnSound} className="min-h-[48px] px-5 rounded-xl border-2 border-charcoal font-bold">Turn on sound</button>}
                    <button type="button" onClick={acknowledge} className="min-h-[48px] px-6 rounded-xl bg-charcoal text-white font-bold">Seen</button>
                </div>
            )}
            {offline && !ringing && (
                <p role="alert" className="fixed inset-x-0 top-0 z-[70] bg-error text-white px-4 py-3 text-center font-bold">
                    No connection. These orders may be out of date.
                </p>
            )}
            {children}
        </OrderContext.Provider>
    );
};
