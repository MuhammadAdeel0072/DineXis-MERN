import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { AlertCircle, Search } from 'lucide-react';
import api from '../services/api';

/** Mark dishes sold out when the kitchen runs out. */
const Availability = () => {
    const [dishes, setDishes] = useState(null);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [busyId, setBusyId] = useState(null);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get('/products');
            setDishes(data);
            setError('');
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load the menu.');
        }
    }, []);
    useEffect(() => { load(); }, [load]);

    const change = async (dish) => {
        if (busyId) return;
        setBusyId(dish._id);
        const isAvailable = dish.isAvailable === false;
        try {
            await api.patch(`/products/${dish._id}/availability`, { isAvailable });
            setDishes((list) => list.map((d) => (d._id === dish._id ? { ...d, isAvailable } : d)));
            toast.success(isAvailable ? `${dish.name} can be ordered again` : `${dish.name} is sold out`);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not change this dish');
        } finally {
            setBusyId(null);
        }
    };

    const shown = (dishes || [])
        .filter((dish) => `${dish.name} ${dish.category}`.toLowerCase().includes(search.trim().toLowerCase()))
        .sort((a, b) => Number(a.isAvailable !== false) - Number(b.isAvailable !== false) || a.name.localeCompare(b.name));

    return (
        <div className="space-y-6 max-w-4xl mx-auto min-w-0">
            <header>
                <h1 className="text-3xl sm:text-4xl font-serif font-black mb-1 tracking-tighter">Sold <span className="text-gold">out</span></h1>
                <p className="text-muted text-sm">Customers cannot order a dish while it is marked sold out.</p>
            </header>
            {error && (
                <div className="dx-alert-error" role="alert">
                    <AlertCircle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
                    <p className="flex-1">{error}</p>
                    <button type="button" onClick={load} className="dx-btn dx-btn-primary">Retry</button>
                </div>
            )}
            <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted" aria-hidden="true" />
                <input type="search" aria-label="Search dishes" placeholder="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input pl-12 min-h-[52px]" />
            </div>
            {!dishes ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading menu…</span></div>) : shown.length === 0 ? (
                <p className="dx-empty">No dishes match.</p>
            ) : (
                <ul className="divide-y divide-white/5 glass rounded-3xl border border-white/5">
                    {shown.map((dish) => {
                        const soldOut = dish.isAvailable === false;
                        return (
                            <li key={dish._id} className="flex items-center justify-between gap-4 p-4 sm:px-6">
                                <div className="min-w-0">
                                    <p className="font-bold text-soft-white break-words">{dish.name}</p>
                                    <p className={`text-sm ${soldOut ? 'text-error font-bold' : 'text-muted'}`}>{soldOut ? 'Sold out' : dish.category}</p>
                                </div>
                                <button type="button" disabled={busyId === dish._id} onClick={() => change(dish)} className={`dx-btn min-h-[52px] shrink-0 disabled:opacity-50 ${soldOut ? 'dx-btn-primary' : 'dx-btn-ghost'}`}>
                                    {busyId === dish._id ? 'Saving…' : soldOut ? 'Available again' : 'Mark sold out'}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
};

export default Availability;
