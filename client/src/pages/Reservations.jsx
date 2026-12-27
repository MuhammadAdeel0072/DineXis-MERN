import { useState, useEffect } from 'react';
import { createReservation, getMyReservations, getAvailability, cancelReservation } from '../services/reservationService';
import { getPaymentConfig } from '../services/paymentService';
import { Calendar, Clock, Users, Phone, CheckCircle, Loader2, AlertCircle, Landmark, ChevronRight, ChevronLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import { useSocket } from '../hooks/useSocket';
import { useBranches, useBusinessSettings } from '../services/settingsService';

const USUAL_TIMES = ['12:00', '13:00', '14:00', '18:00', '19:00', '20:00', '21:00', '22:00'];
const clock = (time) => new Date(`2000-01-01T${time}:00Z`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });

const Reservations = () => {
    const [reservations, setReservations] = useState([]);
    const [loading, setLoading] = useState(true);
    const { siteUpdate } = useSocket();
    const [activeTab, setActiveTab] = useState('book');
    const [bookingStep, setBookingStep] = useState(1);
    const [isBooking, setIsBooking] = useState(false);
    const [phoneError, setPhoneError] = useState('');
    const [paymentConfig, setPaymentConfig] = useState(null);
    const [paymentRef, setPaymentRef] = useState('');
    const [hasPaid, setHasPaid] = useState(false);
    const [showPaymentInfo, setShowPaymentInfo] = useState(false);
    const [checked, setChecked] = useState(null); // the server's answer for one day, time and number of guests
    const [cancelling, setCancelling] = useState(null);
    const { settings } = useBusinessSettings();
    const advance = settings?.reservationAdvance; // undefined until it is known
    const advanceText = `Rs. ${(advance ?? 0).toLocaleString()}`;

    const [formData, setFormData] = useState({
        date: '',
        time: '19:00',
        numberOfPeople: '2',
        occasion: '',
        specialRequests: '',
        phone: '',
        paymentMethod: 'EasyPaisa'
    });

    useEffect(() => {
        fetchReservations();
        fetchPaymentConfig();
    }, [siteUpdate]);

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
        if (cancelling || !window.confirm(`Cancel your table on ${new Date(reservation.reservationDate).toLocaleDateString(undefined, { timeZone: 'UTC' })} at ${reservation.reservationTime}?${reservation.paymentStatus === 'Paid' ? ' Please call the restaurant about your advance.' : ''}`)) return;
        setCancelling(reservation._id);
        try {
            await cancelReservation(reservation._id);
            toast.success('Reservation cancelled');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not cancel. Please try again.');
        } finally {
            setCancelling(null);
            fetchReservations();
        }
    };

    const fetchReservations = async () => {
        try {
            const data = await getMyReservations();
            setReservations(data);
        } catch {
            toast.error('Failed to load reservations');
        } finally {
            setLoading(false);
        }
    };

    const fetchPaymentConfig = async () => {
        try {
            const config = await getPaymentConfig();
            setPaymentConfig(config);
        } catch (error) {
            console.error('Failed to load payment config', error);
        }
    };

    const handlePhoneChange = (e) => {
        let val = e.target.value.replace(/\D/g, ''); // Remove non-digits
        if (val.length > 11) val = val.slice(0, 11); // Limit to 11 digits
        
        let formatted = val;
        if (val.length > 4) {
            formatted = val.slice(0, 4) + '-' + val.slice(4);
        }
        
        setFormData({ ...formData, phone: formatted });
        
        if (formatted && !/^03\d{2}-\d{7}$/.test(formatted)) {
            setPhoneError('Format: 03xx-xxxxxxx');
        } else {
            setPhoneError('');
        }
    };

    const handleBooking = async (e) => {
        e.preventDefault();
        if (advance !== 0 && !hasPaid) {
            toast.error('Please complete payment verification first');
            return;
        }
        
        setIsBooking(true);
        try {
            await createReservation({
                ...formData,
                branchId: branchId || undefined,
                reservationDate: formData.date,
                reservationTime: formData.time,
                numberOfGuests: formData.numberOfPeople,
                paymentMethod: advance ? formData.paymentMethod : undefined,
                paymentReference: advance ? paymentRef : undefined
            });
            setShowPaymentInfo(true);
            setFormData({
                date: '',
                time: '19:00',
                numberOfPeople: '2',
                occasion: '',
                specialRequests: '',
                phone: '',
                paymentMethod: 'EasyPaisa'
            });
            setPaymentRef('');
            setHasPaid(false);
            setBookingStep(1);
            fetchReservations();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to book table');
        } finally {
            setIsBooking(false);
        }
    };

    const getMinMaxDates = () => {
        const today = new Date();
        const maxDate = new Date();
        maxDate.setDate(today.getDate() + 7);
        return {
            min: today.toISOString().split('T')[0],
            max: maxDate.toISOString().split('T')[0],
        };
    };

    const { min, max } = getMinMaxDates();

    const statusColor = (status) => {
        switch (status) {
            case 'Confirmed': return 'dx-badge-success';
            case 'Cancelled': return 'dx-badge-error';
            case 'No-show': return 'dx-badge-error';
            case 'Seated': return 'dx-badge-success';
            case 'Completed': return 'dx-badge-info';
            default: return 'dx-badge-warning';
        }
    };

    return (
        <div className="container mx-auto px-4 md:px-6 py-8 md:py-12 max-w-5xl">
            {/* Header */}
            <div className="mb-8 text-center">
                <h1 className="text-3xl sm:text-4xl md:text-5xl font-serif font-bold text-white mb-2">Table Reservation</h1>
                <p className="text-gold/60 font-medium tracking-widest uppercase text-xs">
                    Secure your spot for an unforgettable experience
                </p>
            </div>

            {/* Tabs */}
            <div className="flex justify-center gap-2 sm:gap-3 mb-8 sm:mb-10 max-w-md mx-auto">
                <button 
                    onClick={() => { setActiveTab('book'); setBookingStep(1); }}
                    className={`flex-1 sm:flex-none px-4 sm:px-6 md:px-10 py-3 md:py-4 min-h-[48px] rounded-full font-black text-xs md:text-sm uppercase tracking-wide sm:tracking-widest transition-all ${activeTab === 'book' ? 'bg-gold text-charcoal shadow-[0_0_20px_rgba(212,175,55,0.3)]' : 'bg-white/5 text-muted hover:text-white hover:bg-white/10 border border-white/5'}`}
                >
                    Book a Table
                </button>
                <button 
                    onClick={() => setActiveTab('bookings')}
                    className={`flex-1 sm:flex-none px-4 sm:px-6 md:px-10 py-3 md:py-4 min-h-[48px] rounded-full font-black text-xs md:text-sm uppercase tracking-wide sm:tracking-widest transition-all ${activeTab === 'bookings' ? 'bg-gold text-charcoal shadow-[0_0_20px_rgba(212,175,55,0.3)]' : 'bg-white/5 text-muted hover:text-white hover:bg-white/10 border border-white/5'}`}
                >
                    My Bookings
                </button>
            </div>

            <AnimatePresence mode="wait">
                {activeTab === 'book' ? (
                    <motion.div 
                        key="book"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -20 }}
                        transition={{ duration: 0.3 }}
                        className="w-full mx-auto"
                    >
                        <div className="bg-white/[0.02] backdrop-blur-3xl border border-white/5 p-4 sm:p-6 md:p-10 rounded-[1.75rem] sm:rounded-[2.5rem] md:rounded-[3rem] shadow-2xl w-full max-w-5xl mx-auto">
                            <div className="flex items-center gap-4 mb-6 sm:mb-8 pb-6 border-b border-white/5 min-w-0">
                                <div className="w-12 h-12 shrink-0 bg-gold/10 rounded-2xl flex items-center justify-center">
                                    <Calendar className="w-6 h-6 text-gold" />
                                </div>
                                <div>
                                    <h3 className="text-xl md:text-2xl font-serif font-bold text-white">Booking Details</h3>
                                    <p className="text-muted text-xs mt-1">Fill in the details to reserve your table</p>
                                </div>
                            </div>

                            <form onSubmit={handleBooking} className="w-full">
                                {/* Stepper Header */}
                                <div className="flex items-center justify-center mb-8 sm:mb-10">
                                    <div className={`flex items-center gap-3 transition-colors duration-300 ${bookingStep >= 1 ? 'text-gold' : 'text-muted'}`}>
                                        <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shadow-lg ${bookingStep >= 1 ? 'bg-gold text-charcoal shadow-gold/20' : 'bg-white/5 border border-white/10'}`}>1</div>
                                        <span className="font-bold text-xs uppercase tracking-widest hidden sm:block">Details</span>
                                    </div>
                                    <div className={`h-[2px] w-10 sm:w-24 mx-2 sm:mx-4 rounded-full transition-colors duration-300 ${bookingStep === 2 ? 'bg-gold' : 'bg-white/10'}`}></div>
                                    <div className={`flex items-center gap-3 transition-colors duration-300 ${bookingStep === 2 ? 'text-gold' : 'text-muted'}`}>
                                        <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shadow-lg ${bookingStep === 2 ? 'bg-gold text-charcoal shadow-gold/20' : 'bg-white/5 border border-white/10'}`}>2</div>
                                        <span className="font-bold text-xs uppercase tracking-widest hidden sm:block">Contact</span>
                                    </div>
                                </div>

                                <div className="bg-white/[0.01] border border-white/5 p-4 sm:p-6 md:p-8 rounded-[1.5rem] sm:rounded-[2rem] relative overflow-hidden sm:min-h-[400px]">
                                    <AnimatePresence mode="wait">
                                        {bookingStep === 1 ? (
                                            <motion.div 
                                                key="step1"
                                                initial={{ opacity: 0, x: -20 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                exit={{ opacity: 0, x: 20 }}
                                                transition={{ duration: 0.3 }}
                                                className="space-y-6"
                                            >
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
                                                    {branches.length > 0 && (
                                                        <div className="space-y-2">
                                                            <label htmlFor="booking-branch" className="dx-label">Branch</label>
                                                            <select id="booking-branch" required value={branchId} onChange={(e) => setBranchId(e.target.value)} className="dx-input">
                                                                <option value="">Choose a branch</option>
                                                                {branches.map((b) => <option key={b._id} value={b._id}>{b.name}{b.address && `, ${b.address}`}</option>)}
                                                            </select>
                                                        </div>
                                                    )}

                                                    {/* Date */}
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black uppercase tracking-widest text-gold/60 ml-1 flex items-center gap-2">
                                                            <Calendar className="w-3 h-3" /> Date *
                                                        </label>
                                                        <input
                                                            type="date"
                                                            required
                                                            min={min}
                                                            max={max}
                                                            className="w-full bg-black/20 border border-white/10 rounded-2xl p-4 focus:border-gold outline-none text-white transition-all [color-scheme:dark] text-sm"
                                                            value={formData.date}
                                                            onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                                                        />
                                                    </div>

                                                    {/* Time */}
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black uppercase tracking-widest text-gold/60 ml-1 flex items-center gap-2">
                                                            <Clock className="w-3 h-3" /> Time *
                                                        </label>
                                                        <select
                                                            className="w-full bg-black/20 border border-white/10 rounded-2xl p-4 focus:border-gold outline-none text-white transition-all [&>option]:bg-[#1a1a1a] [&>option]:text-white text-sm"
                                                            value={formData.time}
                                                            onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                                                        >
                                                            {times.map((t) => <option key={t} value={t}>{clock(t)}</option>)}
                                                        </select>
                                                    </div>

                                                    {/* Guests */}
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black uppercase tracking-widest text-gold/60 ml-1 flex items-center gap-2">
                                                            <Users className="w-3 h-3" /> Guests *
                                                        </label>
                                                        <input
                                                            type="number"
                                                            min="1"
                                                            max="20"
                                                            required
                                                            className="w-full bg-black/20 border border-white/10 rounded-2xl p-4 focus:border-gold outline-none text-white transition-all text-sm"
                                                            value={formData.numberOfPeople}
                                                            onChange={(e) => setFormData({ ...formData, numberOfPeople: e.target.value })}
                                                        />
                                                    </div>

                                                    {/* Occasion */}
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black uppercase tracking-widest text-gold/60 ml-1">
                                                            Occasion <span className="text-white/20">(optional)</span>
                                                        </label>
                                                        <input
                                                            placeholder="e.g. Birthday"
                                                            className="w-full bg-black/20 border border-white/10 rounded-2xl p-4 focus:border-gold outline-none text-white transition-all placeholder:text-muted text-sm"
                                                            value={formData.occasion}
                                                            onChange={(e) => setFormData({ ...formData, occasion: e.target.value })}
                                                        />
                                                    </div>
                                                </div>

                                                {/* Special Requests */}
                                                <div className="space-y-2 mt-4">
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-gold/60 ml-1">
                                                        Special Requests <span className="text-white/20">(optional)</span>
                                                    </label>
                                                    <textarea
                                                        rows={3}
                                                        placeholder="e.g. wheelchair access, high chair needed..."
                                                        className="w-full bg-black/20 border border-white/10 rounded-2xl p-4 focus:border-gold outline-none text-white transition-all placeholder:text-muted resize-none text-sm"
                                                        value={formData.specialRequests}
                                                        onChange={(e) => setFormData({ ...formData, specialRequests: e.target.value })}
                                                    />
                                                </div>

                                                <p role="status" className={`min-h-[1.5rem] text-sm font-bold ${answer && !answer.available ? 'text-error' : 'text-success'}`}>
                                                    {answer && (answer.available ? 'A table is free at this time.' : answer.message)}
                                                </p>
                                                <div className="pt-2">
                                                    <button
                                                        type="button"
                                                        disabled={!answer?.available}
                                                        onClick={() => setBookingStep(2)}
                                                        className="w-full sm:w-1/2 ml-auto bg-gold hover:bg-gold/90 text-charcoal font-black py-4 rounded-2xl flex items-center justify-center gap-2 shadow-[0_0_30px_rgba(212,175,55,0.2)] hover:shadow-[0_0_40px_rgba(212,175,55,0.4)] active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed text-xs tracking-widest uppercase"
                                                    >
                                                        Next Step <ChevronRight className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </motion.div>
                                        ) : (
                                            <motion.div 
                                                key="step2"
                                                initial={{ opacity: 0, x: 20 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                exit={{ opacity: 0, x: -20 }}
                                                transition={{ duration: 0.3 }}
                                                className="space-y-6 max-w-xl mx-auto"
                                            >
                                                <div className="space-y-4 flex-1">
                                                    {/* Phone */}
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black uppercase tracking-widest text-gold/60 ml-1 flex items-center gap-2">
                                                            <Phone className="w-3 h-3" /> Phone *
                                                        </label>
                                                        <input
                                                            type="tel"
                                                            required
                                                            placeholder="03xx-xxxxxxx"
                                                            className={`w-full bg-black/20 border rounded-2xl p-4 focus:border-gold outline-none text-white transition-all placeholder:text-muted text-sm ${phoneError ? 'border-error/60' : 'border-white/10'}`}
                                                            value={formData.phone}
                                                            onChange={handlePhoneChange}
                                                        />
                                                        {phoneError && <p className="text-red-500 text-[10px] ml-1 font-bold">{phoneError}</p>}
                                                    </div>
                                                    
                                                    {advance > 0 && <>
                                                    {/* Payment Method */}
                                                    <div className="space-y-2">
                                                        <label className="text-[10px] font-black uppercase tracking-widest text-gold/60 ml-1 flex items-center gap-2">
                                                            <Landmark className="w-3 h-3" /> Payment Method
                                                        </label>
                                                        <select
                                                            className="w-full bg-black/20 border border-white/10 rounded-2xl p-4 focus:border-gold outline-none text-white transition-all [&>option]:bg-[#1a1a1a] [&>option]:text-white text-sm"
                                                            value={formData.paymentMethod}
                                                            onChange={(e) => { setFormData({ ...formData, paymentMethod: e.target.value }); setHasPaid(false); setPaymentRef(''); }}
                                                        >
                                                            <option value="EasyPaisa">EasyPaisa</option>
                                                            <option value="JazzCash">JazzCash</option>
                                                            <option value="Bank Transfer">Bank Transfer</option>
                                                        </select>
                                                    </div>

                                                    {/* Compact Payment Info Box */}
                                                    <div className="bg-gradient-to-br from-gold/10 to-transparent border border-gold/20 rounded-2xl p-4 sm:p-6 relative overflow-hidden group mt-6">
                                                        <div className="absolute top-0 left-0 w-1 h-full bg-gold"></div>
                                                        <div className="flex flex-col gap-5 relative z-10">
                                                            <div className="space-y-2">
                                                                <div className="flex items-center gap-2 text-gold font-bold text-sm uppercase tracking-widest">
                                                                    <AlertCircle className="w-4 h-4" /> Advance ({advanceText})
                                                                </div>
                                                                <p className="text-muted text-xs">
                                                                    Send <strong className="text-white">{advanceText}</strong> to verify booking:
                                                                </p>
                                                                {formData.paymentMethod === 'EasyPaisa' && (
                                                                    <div className="text-base sm:text-lg font-black text-gold tracking-wide sm:tracking-widest font-mono bg-black/20 p-3 rounded-xl border border-white/5 block max-w-full dx-break">
                                                                        {paymentConfig?.easypaisaNumber || 'Not available. Please choose another method or call us.'}
                                                                    </div>
                                                                )}
                                                                {formData.paymentMethod === 'JazzCash' && (
                                                                    <div className="text-base sm:text-lg font-black text-gold tracking-wide sm:tracking-widest font-mono bg-black/20 p-3 rounded-xl border border-white/5 block max-w-full dx-break">
                                                                        {paymentConfig?.jazzcashNumber || 'Not available. Please choose another method or call us.'}
                                                                    </div>
                                                                )}
                                                                {formData.paymentMethod === 'Bank Transfer' && (
                                                                    <div className="text-base font-bold text-gold bg-black/20 p-3 rounded-xl border border-white/5 block max-w-full dx-break">
                                                                        {paymentConfig?.bankAccount ? `${paymentConfig.bankName} - ${paymentConfig.bankAccount} (${paymentConfig.accountTitle})` : 'Not available. Please choose another method or call us.'}
                                                                    </div>
                                                                )}
                                                            </div>

                                                            <div className="flex flex-col gap-3">
                                                                <input 
                                                                    type="text"
                                                                    placeholder="Enter Transaction ID / Ref here"
                                                                    className="w-full bg-black/40 border border-white/10 rounded-xl p-3.5 focus:border-gold outline-none text-white transition-all text-sm"
                                                                    value={paymentRef}
                                                                    onChange={(e) => setPaymentRef(e.target.value)}
                                                                />
                                                                <button 
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const account = { EasyPaisa: 'easypaisaNumber', JazzCash: 'jazzcashNumber' }[formData.paymentMethod] || 'bankAccount';
                                                                        if (!paymentConfig?.[account]) {
                                                                            toast.error('This payment method is not available');
                                                                            return;
                                                                        }
                                                                        if (!paymentRef.trim()) {
                                                                            toast.error('Please enter payment reference');
                                                                            return;
                                                                        }
                                                                        setHasPaid(true);
                                                                        toast.success('Payment Recorded!', { icon: '💰' });
                                                                    }}
                                                                    className={`w-full min-h-[48px] py-3.5 rounded-xl font-black text-xs uppercase tracking-widest transition-all shadow-lg ${hasPaid ? 'bg-success/20 text-success border border-success/30 ' : 'bg-gold/10 hover:bg-gold/20 text-gold border border-gold/20'}`}
                                                                >
                                                                    {hasPaid ? '✓ Verified' : 'Verify'}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    </>}
                                                </div>

                                                <div className="flex flex-col-reverse sm:flex-row gap-3 sm:gap-4 pt-4 dx-sticky-action sm:static bg-charcoal/95 sm:bg-transparent -mx-2 px-2 pt-3 sm:mx-0 sm:px-0 rounded-t-3xl sm:rounded-none sm:pb-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => setBookingStep(1)}
                                                        className="w-full sm:w-1/3 min-h-[52px] bg-white/5 hover:bg-white/10 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2 transition-all border border-white/10 text-xs tracking-widest uppercase"
                                                    >
                                                        <ChevronLeft className="w-4 h-4" /> Back
                                                    </button>
                                                    <button
                                                        type="submit"
                                                        disabled={isBooking || !!phoneError || advance === undefined || (advance !== 0 && !hasPaid)}
                                                        className="flex-1 min-h-[52px] bg-gold hover:bg-gold/90 text-charcoal font-black py-4 rounded-2xl flex items-center justify-center gap-2 shadow-[0_0_30px_rgba(212,175,55,0.2)] hover:shadow-[0_0_40px_rgba(212,175,55,0.4)] active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed text-xs tracking-widest uppercase"
                                                    >
                                                        {isBooking ? <Loader2 className="w-5 h-5 animate-spin" /> : hasPaid || advance === 0 ? 'Confirm Booking' : 'Complete Payment'}
                                                    </button>
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            </form>
                        </div>
                    </motion.div>
                ) : (
                    <motion.div 
                        key="bookings"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -20 }}
                        transition={{ duration: 0.3 }}
                        className="max-w-4xl mx-auto"
                    >
                        {loading ? (
                            <div className="grid gap-4">
                                {[...Array(3)].map((_, i) => (
                                    <div key={i} className="h-28 bg-white/[0.03] rounded-3xl animate-pulse border border-white/5" />
                                ))}
                            </div>
                        ) : reservations.length === 0 ? (
                            <div className="bg-white/[0.02] border border-white/5 p-8 sm:p-16 rounded-[2rem] sm:rounded-[3rem] text-center backdrop-blur-xl">
                                <div className="w-24 h-24 bg-white/5 rounded-full flex items-center justify-center mx-auto mb-6">
                                    <Calendar className="w-10 h-10 text-gold/40" />
                                </div>
                                <h3 className="text-2xl font-serif font-bold text-white mb-2">No Reservations Yet</h3>
                                <p className="text-muted mb-6 text-sm">Your booking history will appear here once you make a reservation.</p>
                                <button
                                    onClick={() => setActiveTab('book')}
                                    className="px-8 py-3 min-h-[48px] w-full sm:w-auto bg-white/5 hover:bg-white/10 text-white rounded-full text-xs font-black uppercase tracking-widest transition-colors border border-white/10"
                                >
                                    Make a Booking
                                </button>
                            </div>
                        ) : (
                            <div className="grid gap-4">
                                {reservations.map((res) => (
                                    <div
                                        key={res._id}
                                        className="bg-white/[0.02] border border-white/5 rounded-[2rem] p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 hover:bg-white/[0.04] hover:border-gold/20 transition-all group"
                                    >
                                        <div className="flex items-center gap-4 sm:gap-5 w-full sm:w-auto min-w-0">
                                            {/* Date block */}
                                            <div className="w-14 h-14 bg-gradient-to-br from-gold/20 to-gold/5 border border-gold/10 rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-inner">
                                                <span className="text-gold font-black text-lg leading-none">
                                                    {new Date(res.reservationDate).getUTCDate()}
                                                </span>
                                                <span className="text-gold/60 text-[10px] uppercase font-black tracking-widest mt-0.5">
                                                    {new Date(res.reservationDate).toLocaleString('default', { month: 'short', timeZone: 'UTC' })}
                                                </span>
                                            </div>

                                            <div className="flex-1 min-w-0">
                                                <h4 className="text-white font-bold text-base mb-1.5 flex flex-wrap items-center gap-2 dx-break">
                                                    {res.occasion || 'Regular Dining'}
                                                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-widest ${statusColor(res.status)}`}>
                                                        {res.status}
                                                    </span>
                                                </h4>
                                                <div className="flex flex-wrap gap-2 sm:gap-3 text-xs text-muted font-medium">
                                                    <span className="flex items-center gap-1.5 bg-black/20 px-2.5 py-1 rounded-lg">
                                                        <Clock className="w-3.5 h-3.5 text-gold" /> {res.reservationTime}
                                                    </span>
                                                    <span className="flex items-center gap-1.5 bg-black/20 px-2.5 py-1 rounded-lg">
                                                        <Users className="w-3.5 h-3.5 text-gold" /> {res.numberOfGuests} Guests
                                                    </span>
                                                    {res.tableNumber && <span className="bg-black/20 px-2.5 py-1 rounded-lg">Table {res.tableNumber}</span>}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-center w-full sm:w-auto gap-3 shrink-0 pt-4 sm:pt-0 border-t border-white/5 sm:border-none">
                                            {['Pending', 'Confirmed'].includes(res.status) && (!res.startsAt || new Date(res.startsAt) > new Date()) && (
                                                <button type="button" disabled={cancelling === res._id} onClick={() => handleCancel(res)} className="dx-btn-ghost text-xs">Cancel booking</button>
                                            )}
                                            {!res.advanceAmount ? null : res.paymentStatus === 'Pending' ? (
                                                <div className="flex items-center gap-1.5 text-[10px] text-amber-400 font-bold uppercase tracking-widest bg-amber-400/10 px-3 py-1.5 rounded-full border border-amber-400/20">
                                                    <AlertCircle className="w-3 h-3" /> Advance Pending
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-1.5 text-[10px] text-success font-bold uppercase tracking-widest bg-success/10 px-3 py-1.5 rounded-full border border-success/20">
                                                    <CheckCircle className="w-3 h-3" /> Advance Paid
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Payment Instructions Modal ── */}
            <AnimatePresence>
                {showPaymentInfo && (
                    <div className="dx-modal-backdrop z-[100] sm:p-6 bg-black/90 backdrop-blur-sm">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="bg-[#1a1a1a] border border-white/10 p-6 sm:p-12 rounded-[2rem] sm:rounded-[3rem] max-w-md w-full dx-modal-panel shadow-[0_50px_100px_rgba(0,0,0,0.8)] text-center relative"
                        >
                            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-success/10 rounded-full flex items-center justify-center mx-auto mb-6 sm:mb-8 border border-success/20">
                                <CheckCircle className="w-8 h-8 sm:w-10 sm:h-10 text-success" />
                            </div>
                            <h2 className="text-2xl sm:text-3xl font-serif font-black text-white mb-3">Booking Requested!</h2>
                            <p className="text-muted text-sm mb-8 leading-relaxed">
                                Your reservation has been placed successfully. The restaurant will confirm it soon.
                            </p>

                            <button
                                onClick={() => {
                                    setShowPaymentInfo(false);
                                    setActiveTab('bookings');
                                }}
                                className="w-full bg-white/5 hover:bg-white/10 text-white font-black py-4 rounded-2xl transition-colors border border-white/10 text-sm tracking-widest uppercase"
                            >
                                View My Bookings
                            </button>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default Reservations;

