import { useCallback, useEffect, useState } from 'react';
import { getMyCash } from '../services/api';
import { useRider } from '../hooks/useRider';

const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString()}`;
const name = (person) => [person?.firstName, person?.lastName].filter(Boolean).join(' ') || 'the counter';

/** Delivery cash I hold, and what I handed in before. */
const Cash = () => {
    const { myOrders } = useRider();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');

    const load = useCallback(() => getMyCash()
        .then((result) => { setData(result); setError(''); })
        .catch((err) => setError(err.response?.data?.message || 'Your cash could not be loaded.')), []);
    // Orders refresh regularly and after each delivery; the cash follows them.
    useEffect(() => { load(); }, [load, myOrders]);

    return (
        <div className="max-w-3xl mx-auto space-y-6 min-w-0">
            <h1 className="text-3xl font-serif font-black text-soft-white tracking-tighter">My cash</h1>
            {error && <div role="alert" className="dx-alert-error"><p className="flex-1 text-sm">{error}</p><button type="button" onClick={load} className="dx-btn dx-btn-ghost">Retry</button></div>}
            {!data ? (!error && <div role="status" className="dx-skeleton h-48"><span className="sr-only">Loading…</span></div>) : (
                <>
                    <section aria-labelledby="cash-now" className="dx-card space-y-4">
                        <h2 id="cash-now" className="text-sm text-muted">Cash to hand in</h2>
                        <p className="text-4xl font-serif font-black text-gold break-words">{rupees(data.cashInHand)}</p>
                        {data.payments.length === 0 ? <p className="text-sm text-muted">You hold no delivery cash.</p> : (
                            <ul className="divide-y divide-white/5">
                                {data.payments.map((p) => (
                                    <li key={p._id} className="py-3 flex justify-between gap-4 text-sm">
                                        <span className="text-muted min-w-0 break-words">#{p.order?.orderNumber} · {new Date(p.paidAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                                        <span className="font-bold text-soft-white shrink-0">{rupees(p.amount)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                    <section aria-labelledby="cash-before" className="dx-card space-y-3">
                        <h2 id="cash-before" className="text-lg font-serif font-bold text-gold">Handed in</h2>
                        {data.settlements.length === 0 ? <p className="text-sm text-muted">Nothing yet.</p> : (
                            <ul className="divide-y divide-white/5">
                                {data.settlements.map((s) => (
                                    <li key={s._id} className="py-3 text-sm">
                                        <p className="flex justify-between gap-4"><span className="text-muted">{new Date(s.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}, to {name(s.receivedBy)}</span><span className="font-bold text-soft-white shrink-0">{rupees(s.receivedCash)}</span></p>
                                        {s.difference !== 0 && <p className="text-error mt-1 break-words">{rupees(Math.abs(s.difference))} {s.difference < 0 ? 'missing' : 'too much'}: {s.reason}{s.status === 'review' ? ' (being checked)' : ''}</p>}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </>
            )}
        </div>
    );
};

export default Cash;
