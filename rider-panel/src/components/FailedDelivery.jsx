import { useEffect, useId, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useRider } from '../hooks/useRider';

// The same list as the server's orderRules.
const REASONS = {
    customer_unreachable: 'Customer could not be reached',
    wrong_address: 'Wrong address',
    customer_refused: 'Customer refused the order',
    customer_unable_to_pay: 'Customer could not pay',
    vehicle_problem: 'Problem with my vehicle',
    other: 'Other reason',
};

/** "Could not deliver" button with its form. Shown only while it applies. */
const FailedDelivery = ({ order }) => {
    const { fail } = useRider();
    const dialog = useRef(null);
    const id = useId();
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);

    if (!['PICKED_UP', 'ARRIVED', 'OUT_FOR_DELIVERY'].includes(order.status) || order.codCollected) return null;

    const submit = async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError('');
        try {
            await fail(order._id, { reason, note });
            toast.success('Reported. Bring the order back to the restaurant.');
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save. Check your connection and retry.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className="dx-btn dx-btn-ghost w-full sm:w-auto min-h-[52px] px-4 text-sm">Could not deliver</button>
            {open && (
                <dialog ref={dialog} aria-labelledby={`${id}-title`} onClose={() => setOpen(false)} onCancel={(e) => { if (busy) e.preventDefault(); }}
                    className="dx-card w-[calc(100vw-2rem)] max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto m-auto backdrop:bg-black/70 text-soft-white">
                    <form onSubmit={submit} className="space-y-4">
                        <h2 id={`${id}-title`} className="text-lg font-bold">Why could you not deliver it?</h2>
                        {error && <p role="alert" className="dx-alert-error text-sm">{error}</p>}
                        <fieldset className="space-y-1">
                            <legend className="sr-only">Reason</legend>
                            {Object.entries(REASONS).map(([key, label]) => (
                                <label key={key} className="flex items-center gap-3 min-h-[48px] text-sm">
                                    <input type="radio" name={`${id}-reason`} required checked={reason === key} onChange={() => setReason(key)} className="w-5 h-5 shrink-0 accent-[#d4af37]" /> {label}
                                </label>
                            ))}
                        </fieldset>
                        <div>
                            <label htmlFor={`${id}-note`} className="block text-sm text-muted mb-2">{reason === 'other' ? 'What happened?' : 'Note (optional)'}</label>
                            <textarea id={`${id}-note`} rows={2} required={reason === 'other'} minLength={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="dx-input w-full" />
                        </div>
                        <div className="flex flex-col-reverse sm:flex-row gap-3">
                            <button type="button" disabled={busy} onClick={() => dialog.current?.close()} className="dx-btn dx-btn-ghost flex-1 min-h-[52px]">Go back</button>
                            <button type="submit" disabled={busy || !reason} className="dx-btn dx-btn-primary flex-1 min-h-[52px]">{busy ? 'Saving…' : 'Report'}</button>
                        </div>
                    </form>
                </dialog>
            )}
        </>
    );
};

export default FailedDelivery;
