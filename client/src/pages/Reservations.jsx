import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Armchair, Loader2, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { ActionBar, Bars, Choice, Empty, Loading, Notice, PageHead, Sheet } from '../components/ui';
import { useSocket } from '../hooks/useSocket';
import { getPaymentConfig } from '../services/paymentService';
import { cancelReservation, createReservation, getAvailability, getMyReservations } from '../services/reservationService';
import { useBranches, useBusinessSettings } from '../services/settingsService';
import { dayValue } from '../utils/dates';
import { hour, money } from '../utils/money';
import { useNewest } from '../hooks/useNewest';
import { useAuth } from '../hooks/useAuth';
import { PHONE_HELP, mobileNumber, savedPhone } from '../utils/phone';

const USUAL_TIMES = ['12:00', '13:00', '14:00', '18:00', '19:00', '20:00', '21:00', '22:00'];
const NEW_BOOKING = { date: '', time: '19:00', numberOfPeople: '2', occasion: '', specialRequests: '', paymentMethod: '' };
const STATUS = { Pending: ['Waiting for confirmation', 'warning'], Confirmed: ['Confirmed', 'success'], Seated: ['You are at the table', 'success'], Completed: ['Completed', 'info'], Cancelled: ['Cancelled', 'error'], 'No-show': ['Missed', 'error'] };
const dayOf = (date) => new Date(date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const guestsOf = (n) => `${n} ${Number(n) === 1 ? 'guest' : 'guests'}`;

const Reservations = () => {
    const [reservations, setReservations] = useState([]);
    const [loading, setLoading] = useState(true);
    const { siteUpdate } = useSocket();
    const [failed, setFailed] = useState(false);
    const [params, setParams] = useSearchParams();
    const activeTab = params.get('tab') === 'bookings' ? 'bookings' : 'book';
    const setActiveTab = (tab) => { setParams(tab === 'bookings' ? { tab } : {}, { replace: true }); window.scrollTo(0, 0); };
    const [bookingStep, setBookingStep] = useState(1);
    const [isBooking, setIsBooking] = useState(false);
    const { user } = useAuth();
    const [phoneLeft, setPhoneLeft] = useState(false);
    const [paymentConfig, setPaymentConfig] = useState(null);
    const [configFailed, setConfigFailed] = useState(false);
    const [paymentRef, setPaymentRef] = useState('');
    const [requested, setRequested] = useState(false);
    const [asking, setAsking] = useState(null); // the booking to cancel
    const [moreGuests, setMoreGuests] = useState(false);
    const [checked, setChecked] = useState(null); // the server's answer for one day, time and number of guests
    const [cancelling, setCancelling] = useState(null);
    const { settings, failed: settingsFailed, reload: reloadSettings } = useBusinessSettings();
    const advance = settings?.reservationAdvance; // undefined until it is known

    const [formData, setFormData] = useState(NEW_BOOKING);

    const newest = useNewest();
    const fetchReservations = useCallback(async () => {
        const isNewest = newest();
        try {
            const mine = await getMyReservations();
            if (!isNewest()) return;
            setReservations(mine);
            setFailed(false);
        } catch {
            if (isNewest()) setFailed(true);
        } finally {
            setLoading(false);
        }
    }, [newest]);
    const loadConfig = useCallback(() => getPaymentConfig().then((config) => { setPaymentConfig(config); setConfigFailed(false); })
        .catch((error) => { console.error('Payment accounts could not be loaded', error); setConfigFailed(true); }), []);
    useEffect(() => {
        const timer = setTimeout(fetchReservations, 0);
        loadConfig();
        return () => clearTimeout(timer);
    }, [siteUpdate, fetchReservations, loadConfig]);

    const branches = useBranches();
    const [branchId, setBranchId] = useState('');
    const { date, time, numberOfPeople } = formData;
    useEffect(() => {
        if (!date || !time || !numberOfPeople || (branches.length > 0 && !branchId)) return undefined;
        let current = true;
        const timer = setTimeout(() => {
            getAvailability(date, time, numberOfPeople, branchId || undefined)
                .then((answer) => { if (current) setChecked({ ...answer, branchId }); })
                .catch((error) => { if (current) setChecked({ date, time, branchId, guests: Number(numberOfPeople), available: false, message: error.response?.data?.message || 'We could not check this time. Please try again.', times: [] }); });
        }, 250);
        return () => { current = false; clearTimeout(timer); };
    }, [date, time, numberOfPeople, branchId, branches.length]);
    const sameDay = checked && checked.branchId === branchId && checked.date === date && checked.guests === Number(numberOfPeople);
    const answer = sameDay && checked.time === time ? checked : null;
    // The opening hours decide, once the restaurant has entered them.
    const offered = sameDay && checked.hoursKnown ? checked.times : USUAL_TIMES.filter((t) => !sameDay || checked.times.includes(t));
    const times = [...new Set([...offered, time])].sort();

    const handleCancel = async (reservation) => {
        if (cancelling) return;
        setCancelling(reservation._id);
        try {
            await cancelReservation(reservation._id);
            toast.success('Your booking was cancelled');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not cancel. Please try again.');
        } finally {
            setCancelling(null);
            setAsking(null);
            fetchReservations();
        }
    };

    // Only accounts the restaurant has entered can receive the advance.
    const methods = [
        { id: 'EasyPaisa', account: paymentConfig?.easypaisaNumber, app: 'EasyPaisa app' },
        { id: 'JazzCash', account: paymentConfig?.jazzcashNumber, app: 'JazzCash app' },
        { id: 'Bank Transfer', label: 'Bank transfer', account: paymentConfig?.bankAccount, name: [paymentConfig?.bankName, paymentConfig?.accountTitle].filter(Boolean).join(', '), app: 'bank app' },
    ].filter((m) => m.account);
    const method = methods.find((m) => m.id === formData.paymentMethod) || methods[0];
    // With no account to send it to, the advance is paid at the restaurant. The server decides the same way.
    const known = advance !== undefined && (advance === 0 || paymentConfig !== null);
    const payThere = known && advance > 0 && methods.length === 0;
    const sendNow = known && advance > 0 && methods.length > 0;
    const phone = formData.phone ?? savedPhone(user);
    const phoneError = phoneLeft && !mobileNumber(phone) ? PHONE_HELP : '';
    const ready = mobileNumber(phone) && known && (!sendNow || paymentRef.trim());
    const cannotLoad = !known && (settingsFailed || (advance !== 0 && configFailed));

    const handleBooking = async (e) => {
        e.preventDefault();
        if (isBooking || !ready) return;
        
        setIsBooking(true);
        try {
            await createReservation({
                ...formData,
                phone: mobileNumber(phone),
                branchId: branchId || undefined,
                reservationDate: formData.date,
                reservationTime: formData.time,
                numberOfGuests: formData.numberOfPeople,
                paymentMethod: sendNow ? method.id : undefined,
                paymentReference: sendNow ? paymentRef.trim() : undefined
            });
            setRequested(true);
            setActiveTab('bookings');
            setFormData(NEW_BOOKING);
            setMoreGuests(false);
            setPaymentRef('');
            setBookingStep(1);
            fetchReservations();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Your table could not be booked. Please try again.');
            loadConfig(); // the accounts may have changed since the page was opened
        } finally {
            setIsBooking(false);
        }
    };

    const getMinMaxDates = () => {
        const today = new Date();
        const maxDate = new Date();
        maxDate.setDate(today.getDate() + 7);
        return {
            min: dayValue(today),
            max: dayValue(maxDate),
        };
    };

    const { min, max } = getMinMaxDates();

    const setField = (field) => (e) => setFormData({ ...formData, [field]: e.target.value });
    const goTo = (step) => { setBookingStep(step); window.scrollTo(0, 0); };
    const copy = () => navigator.clipboard.writeText(method.account).then(() => toast.success('Copied')).catch(() => toast.error('Could not copy. Please write it down.'));
    const canCancel = (res) => ['Pending', 'Confirmed'].includes(res.status) && (!res.startsAt || new Date(res.startsAt) > new Date());

    if (activeTab === 'bookings') {
        return (
            <div className="dx-narrow pb-8">
                <PageHead title="My bookings" backTo="/reservation" />
                {requested && <Notice kind="success" className="mb-5" title="Booking requested">The restaurant will confirm it soon.</Notice>}
                {loading ? <Loading label="Loading your bookings" />
                    : failed ? <Notice kind="error" title="Your bookings could not be loaded" action={<button type="button" onClick={fetchReservations} className="dx-btn-ghost dx-small">Try again</button>}>Check your connection.</Notice>
                        : reservations.length === 0 ? <Empty icon={Armchair} title="No bookings yet">When you book a table, you find it here.</Empty>
                            : (
                                <ul className="space-y-4">
                                    {reservations.map((res) => {
                                        const [text, kind] = STATUS[res.status] || [res.status, 'info'];
                                        return (
                                            <li key={res._id} className="dx-card p-5">
                                                <h2 className="dx-h3">{dayOf(res.reservationDate)}</h2>
                                                <p className="dx-help mt-1.5 dx-break">{hour(res.reservationTime)} · {guestsOf(res.numberOfGuests)}{res.occasion && ` · ${res.occasion}`}{res.tableNumber && <> · <span>Table {res.tableNumber}</span></>}</p>
                                                <div className="flex flex-wrap gap-2 mt-3">
                                                    <span className={`dx-badge dx-badge-${kind}`}>{text}</span>
                                                    {res.advanceAmount > 0 && res.status !== 'Cancelled' && <span className={`dx-badge dx-badge-${res.paymentStatus === 'Paid' ? 'success' : 'warning'}`}>{res.paymentStatus === 'Paid' ? 'Advance received' : res.paymentMethod === 'At restaurant' ? `Advance of ${money(res.advanceAmount)}: pay at the restaurant` : 'Advance being checked'}</span>}
                                                </div>
                                                {res.status === 'Cancelled' && res.cancelReason && <p className="text-sm text-soft mt-2 dx-break">Reason: {res.cancelReason}</p>}
                                                {canCancel(res) && <button type="button" disabled={cancelling === res._id} onClick={() => setAsking(res)} className="dx-btn-danger dx-small mt-3.5">Cancel booking</button>}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                <ActionBar className="md:mt-6"><button type="button" onClick={() => { setRequested(false); setActiveTab('book'); }} className="dx-btn-primary w-full"><Plus className="w-5 h-5" aria-hidden="true" />Book a table</button></ActionBar>
                <Sheet open={Boolean(asking)} title="Cancel this booking?" onClose={() => { if (!cancelling) setAsking(null); }}>
                    <p className="dx-help mb-5">{asking && `${dayOf(asking.reservationDate)} at ${hour(asking.reservationTime)}.`}{asking?.paymentStatus === 'Paid' && ' Please call the restaurant about your advance.'}</p>
                    <div className="space-y-3"><button type="button" disabled={Boolean(cancelling)} onClick={() => handleCancel(asking)} className="dx-btn-danger w-full">{cancelling ? 'Cancelling…' : 'Yes, cancel it'}</button><button type="button" disabled={Boolean(cancelling)} onClick={() => setAsking(null)} className="dx-btn-ghost w-full">Keep my table</button></div>
                </Sheet>
            </div>
        );
    }

    return (
        <div className="dx-narrow pb-8">
            <PageHead title="Book a table" className="!pb-2 md:!pb-3" onBack={bookingStep === 2 ? () => goTo(1) : undefined}>
                {bookingStep === 1 && <button type="button" onClick={() => setActiveTab('bookings')} className="dx-link">My bookings</button>}
            </PageHead>
            <form onSubmit={handleBooking} noValidate>
                {bookingStep === 1 ? (
                    <div className="space-y-6">
                        <p className="dx-help">Choose when you come and how many you are. We keep a table for you.</p>
                        {cannotLoad ? <Notice kind="error" title="Booking could not be prepared" action={<button type="button" onClick={() => { reloadSettings(); loadConfig(); }} className="dx-btn-ghost dx-small">Try again</button>}>Check your connection.</Notice>
                            : sendNow ? <Notice kind="info" title={`Advance of ${money(advance)}`}>You pay it on the next step. It comes off your bill.</Notice>
                                : payThere ? <Notice kind="info" title={`Advance of ${money(advance)}, paid at the restaurant`}>You pay nothing now. It comes off your bill.</Notice>
                                    : known && <Notice kind="info" title="No advance">You pay nothing to book.</Notice>}
                        {branches.length > 0 && (
                            <div>
                                <label htmlFor="booking-branch" className="dx-label">Branch</label>
                                <select id="booking-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} className="dx-input"><option value="">Choose a branch</option>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}{b.address && `, ${b.address}`}</option>)}</select>
                            </div>
                        )}
                        <div>
                            <label htmlFor="booking-date" className="dx-label">Date</label>
                            <input id="booking-date" type="date" min={min} max={max} value={date} onChange={setField('date')} aria-describedby="booking-date-hint" className="dx-input" />
                            <p id="booking-date-hint" className="dx-hint">Up to 7 days ahead.</p>
                        </div>
                        <div role="group" aria-labelledby="booking-guests">
                            <p id="booking-guests" className="dx-label">Guests</p>
                            <div className="flex flex-wrap items-center gap-2">
                                {['1', '2', '3', '4', '5', '6'].map((n) => <button key={n} type="button" aria-label={guestsOf(n)} aria-pressed={!moreGuests && numberOfPeople === n} onClick={() => { setMoreGuests(false); setFormData({ ...formData, numberOfPeople: n }); }} className="dx-chip w-11 px-0">{n}</button>)}
                                <button type="button" aria-pressed={moreGuests} onClick={() => { setMoreGuests(true); setFormData({ ...formData, numberOfPeople: '7' }); }} className="dx-chip">More</button>
                                {moreGuests && <input type="number" min="1" max="20" inputMode="numeric" aria-label="Number of guests, up to 20" value={numberOfPeople} onChange={setField('numberOfPeople')} className="dx-input w-24 min-h-[44px] py-1.5" />}
                            </div>
                        </div>
                        <div role="group" aria-labelledby="booking-time">
                            <p id="booking-time" className="dx-label">Time</p>
                            <div className="flex flex-wrap gap-2">{times.map((t) => <button key={t} type="button" aria-pressed={time === t} onClick={() => setFormData({ ...formData, time: t })} className="dx-chip">{hour(t)}</button>)}</div>
                            <p role="status" className={`min-h-[1.5rem] mt-3 text-sm font-semibold ${answer && !answer.available ? 'text-danger' : 'text-ok'}`}>{answer && (answer.available ? 'A table is free at this time.' : answer.message)}</p>
                        </div>
                        <div><label htmlFor="booking-occasion" className="dx-label">Occasion (optional)</label><input id="booking-occasion" maxLength={100} placeholder="e.g. Birthday" value={formData.occasion} onChange={setField('occasion')} className="dx-input" /></div>
                        <div><label htmlFor="booking-request" className="dx-label">Anything we should know? (optional)</label><input id="booking-request" maxLength={500} placeholder="e.g. a high chair" value={formData.specialRequests} onChange={setField('specialRequests')} className="dx-input" /></div>
                        <button type="button" disabled={!answer?.available || !known} onClick={() => goTo(2)} className="dx-btn-primary w-full">Continue</button>
                    </div>
                ) : (
                    <div className="dx-rise space-y-6">
                        <Bars label="Booking progress" now={1} steps={['Table', sendNow ? 'Phone and advance' : 'Phone']} />
                        <div className="bg-peach rounded-3xl p-5"><p className="font-bold text-lg">{date && dayOf(date)}</p><p className="text-soft">{hour(time)} · {guestsOf(numberOfPeople)}{formData.occasion && ` · ${formData.occasion}`}</p></div>
                        <div>
                            <label htmlFor="booking-phone" className="dx-label">Phone number</label>
                            <input id="booking-phone" type="tel" autoComplete="tel" placeholder="03xx-xxxxxxx" value={phone} onChange={setField('phone')} onBlur={() => setPhoneLeft(Boolean(phone))} aria-invalid={Boolean(phoneError)} aria-describedby="booking-phone-hint" className="dx-input" />
                            <p id="booking-phone-hint" className={phoneError ? 'dx-field-error' : 'dx-hint'}>{phoneError || 'We call this number about your booking.'}</p>
                        </div>
                        {payThere && <Notice kind="info" title={`Advance of ${money(advance)}, paid at the restaurant`}>You pay nothing now. The restaurant confirms your booking, and the advance comes off your bill.</Notice>}
                        {sendNow && (
                            <fieldset className="space-y-3">
                                <legend className="font-bold mb-3">Advance ({money(advance)})</legend>
                                {methods.map((m) => <Choice key={m.id} name="advance-method" title={m.label || m.id} text="Send, then enter the reference" checked={method.id === m.id} onChange={() => setFormData({ ...formData, paymentMethod: m.id })} />)}
                                {method && (
                                    <>
                                        <Notice kind="info" title={`Send ${money(advance)} to ${method.account}`} action={<button type="button" onClick={copy} className="dx-btn-ghost dx-small">Copy</button>}>{method.name || method.id}</Notice>
                                        <div><label htmlFor="booking-reference" className="dx-label">Transaction reference</label><input id="booking-reference" autoComplete="off" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} aria-describedby="booking-reference-hint" className="dx-input" /><p id="booking-reference-hint" className="dx-hint">You find it in your {method.app}. The restaurant checks it, and it comes off your bill.</p></div>
                                    </>
                                )}
                            </fieldset>
                        )}
                        <button type="submit" disabled={!ready || isBooking} aria-busy={isBooking} className="dx-btn-primary w-full">{isBooking ? <><Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />Booking…</> : 'Book the table'}</button>
                    </div>
                )}
            </form>
        </div>
    );
};

export default Reservations;
