import { useState, useCallback } from 'react';

/** The list on the alerts page. OrderContext decides what goes on it. */
const useAlerts = () => {
    const [alerts, setAlerts] = useState([]);

    const addAlert = useCallback((alert) => {
        setAlerts((prev) => {
            const id = alert.id || Date.now();
            if (prev.some((a) => a.id === id)) return prev;
            return [{ timestamp: new Date(), read: false, ...alert, id }, ...prev].slice(0, 50);
        });
    }, []);

    const markRead = (id) => {
        setAlerts(prev => prev.map(a => a.id === id ? { ...a, read: true } : a));
    };

    const clearAll = () => {
        setAlerts([]);
    };

    return { alerts, markRead, clearAll, addAlert };
};

export default useAlerts;
