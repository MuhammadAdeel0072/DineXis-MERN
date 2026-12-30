import { useState, useEffect, useCallback, useRef } from "react";
import socket, { joinKitchen } from "../services/socket";
import api from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useAlertContext } from "../hooks/useAlertContext";
import { OrderContext } from "../hooks/useOrderContext";
import soundService from "../services/soundService";
import { spaced } from '../utils/spaced';
import toast from 'react-hot-toast';
import { dishesText, isDone, isLate, isUrgent, limitOf, nameOf, placeOf, waitOf } from '../utils/orderText';
import { readSettings } from '../utils/settings';

const REFRESH_MS = 10000; // live updates may be unavailable, so always ask too
const RING_MS = 5000;
const WAITING = ['PENDING', 'RECEIVED'];
const COOKING = ['PREPARING', 'COOKED', 'PACKED'];
const SEEN_KEY = 'chefSeenOrders';

const roundOf = (order) => order.rounds?.length || 1;
// A table that orders more rings again, so each round is seen on its own.
const ringKey = (order) => (roundOf(order) > 1 ? `${order._id}:${roundOf(order)}` : order._id);
const hasNewDishes = (order) => WAITING.includes(order.status)
    || (roundOf(order) > 1 && COOKING.includes(order.status) && (order.orderItems || []).some((item) => item.status === 'pending' && item.round === roundOf(order)));

const readList = () => {
    try {
        const list = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
};

export const OrderProvider = ({ children }) => {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [offlineSince, setOfflineSince] = useState(null);
    const [seen, setSeen] = useState(readList);
    const [soundBlocked, setSoundBlocked] = useState(false);
    const { isLoaded, isSignedIn } = useAuth();
    const { addAlert } = useAlertContext();

    const loadedOnce = useRef(false);
    const latest = useRef(0);
    const previous = useRef(new Map());
    const toldLate = useRef(new Set());
    const started = useRef(false);

    const fetchOrders = useCallback(async () => {
        const request = ++latest.current;
        try {
            const { data } = await api.get('/chef/orders');
            if (request !== latest.current) return; // a newer answer is coming
            setOrders(data || []);
            loadedOnce.current = true;
            setError(null);
            setOfflineSince(null);
        } catch (err) {
            if (request !== latest.current) return;
            if (loadedOnce.current) setOfflineSince((since) => since || Date.now()); // keep showing the last known orders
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
        // A new order at once; the many small steps of the others together.
        const [fresh, steps] = [spaced(fetchOrders, 500), spaced(fetchOrders, 3000)];
        const events = [['newOrder', fresh], ['NEW_ORDER', fresh], ['orderUpdate', steps], ['orderDispatchReady', steps]];
        events.forEach(([event, load]) => socket?.on(event, load));
        socket?.on('connect', onConnect);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
            fresh.stop();
            steps.stop();
            events.forEach(([event, load]) => socket?.off(event, load));
            socket?.off('connect', onConnect);
        };
    }, [isLoaded, isSignedIn, fetchOrders]);

    // Entries for the alerts page.
    useEffect(() => {
        if (!loadedOnce.current) return;
        const now = new Map(orders.map((order) => [order._id, order]));
        orders.forEach((order) => {
            if (!hasNewDishes(order)) return;
            const more = roundOf(order) > 1;
            addAlert({ id: `new-${ringKey(order)}`, orderId: order._id, kind: isUrgent(order) ? 'warning' : 'info', title: `${more ? 'More dishes for' : 'New order'} ${nameOf(order)}`, message: dishesText(order) });
            if (WAITING.includes(order.status) && Date.now() - new Date(order.lastSentAt || order.createdAt).getTime() > 10 * 60000) {
                addAlert({ id: `late-${order._id}`, orderId: order._id, kind: 'warning', title: `${nameOf(order)} has not been started`, message: 'It has waited for more than 10 minutes.' });
            }
        });
        orders.forEach((order) => {
            const before = previous.current.get(order._id);
            if (before && !isUrgent(before) && isUrgent(order) && !isDone(order)) {
                addAlert({ id: `urgent-${order._id}`, orderId: order._id, kind: 'warning', title: `${nameOf(order)} is now ${order.priority.toLowerCase() === 'vip' ? 'VIP' : 'urgent'}`, message: 'Cook it first.' });
            }
        });
        const late = orders.filter((order) => isLate(order) && !toldLate.current.has(ringKey(order)));
        late.forEach((order) => {
            toldLate.current.add(ringKey(order));
            addAlert({ id: `over-${ringKey(order)}`, orderId: order._id, kind: 'error', title: `${nameOf(order)} is late`, message: `${placeOf(order)} has waited ${waitOf(order)} minutes. The limit is ${limitOf(order)}.` });
        });
        // Those already late when the screen opens are plain to see on it.
        if (late.length && started.current) {
            const { lateSound, notifications } = readSettings();
            if (lateSound) soundService.playAlert();
            if (notifications) toast.error(late.length === 1 ? `${nameOf(late[0])} is late` : `${late.length} orders are late`);
        }
        started.current = true;
        const gone = [...previous.current.values()].filter((order) => !now.has(order._id) && [...WAITING, ...COOKING].includes(order.status));
        previous.current = now;
        gone.forEach(async (order) => {
            try {
                const { data } = await api.get(`/chef/orders/${order._id}`);
                if (data.mergedInto) {
                    // Its dishes are still wanted, on another ticket.
                    addAlert({ id: `joined-${order._id}`, kind: 'info', title: `${nameOf(order)} was joined with another order`, message: `${data.cancelReason}. Keep cooking its dishes.` });
                } else if (data.status === 'CANCELLED') {
                    addAlert({ id: `cancelled-${order._id}`, kind: 'error', title: `${nameOf(order)} was cancelled`, message: `Stop work on it. ${data.cancelReason || ''}` });
                    const { sound, notifications } = readSettings();
                    if (sound) soundService.playAlert();
                    if (notifications) toast.error(`Stop work: ${nameOf(order)} was cancelled`, { duration: 10000 });
                }
            } catch (err) {
                console.error('Could not check a missing order', err);
            }
        });
    }, [orders, addAlert]);

    // New orders ring until someone says they have seen them.
    const newOrders = orders.filter((order) => hasNewDishes(order) && !seen.includes(ringKey(order)));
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
        const list = [...seen, ...newOrders.map(ringKey)].slice(-300);
        localStorage.setItem(SEEN_KEY, JSON.stringify(list));
        setSeen(list);
        soundService.unlock();
    };

    const turnOnSound = async () => setSoundBlocked(!(await soundService.playNewOrder()));

    const value = {
        orders,
        loading,
        error,
        offlineSince,
        refreshOrders: fetchOrders,
    };

    return (
        <OrderContext.Provider value={value}>
            {ringing && (
                <div role="alert" className="sticky top-0 z-[70] bg-ink text-page px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                    <p className="dx-name dx-break">
                        {newOrders.length === 1 ? (roundOf(newOrders[0]) > 1 ? 'More dishes for ' : 'New order ') : `${newOrders.length} new orders: `}
                        {newOrders.slice(0, 5).map(nameOf).join(', ')}
                        {newOrders.some(isUrgent) && ' (urgent)'}
                        {newOrders.some((o) => o.specialInstructions || o.orderItems?.some((i) => i.notes)) && ' · has customer notes'}
                    </p>
                    <span className="flex gap-3">
                        {soundBlocked && <button type="button" onClick={turnOnSound} className="min-h-12 px-6 rounded-full border border-page font-semibold">Turn on sound</button>}
                        <button type="button" onClick={acknowledge} className="min-h-12 px-8 rounded-full bg-brand text-on-brand font-semibold">Seen</button>
                    </span>
                </div>
            )}
            {children}
        </OrderContext.Provider>
    );
};
