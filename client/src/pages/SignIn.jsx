import { useState, useEffect, useRef, useCallback } from 'react';
import { Mail, Loader2, ArrowRight, Shield, ChevronLeft, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../hooks/useAuth';
import { motion, AnimatePresence } from 'framer-motion';



const SignIn = () => {
    const { sendOTP, verifyOTP, isSignedIn, loading: authLoading } = useAuth();
    const navigate = useNavigate();

    // Step management: 'phone' or 'otp'
    const [step, setStep] = useState('phone');

    // Email input state
    const [email, setEmail] = useState('');

    // OTP input state
    const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
    const otpRefs = useRef([]);

    // Timer state
    const [resendTimer, setResendTimer] = useState(0);
    const timerRef = useRef(null);

    // Loading/error states
    const [loading, setLoading] = useState(false);
    const submittingRef = useRef(false);

    // Redirect if already signed in
    useEffect(() => {
        if (isSignedIn) {
            navigate('/');
        }
    }, [isSignedIn, navigate]);

    // Resend timer countdown
    useEffect(() => {
        if (resendTimer > 0) {
            timerRef.current = setTimeout(() => setResendTimer(t => t - 1), 1000);
            return () => clearTimeout(timerRef.current);
        }
    }, [resendTimer]);

    // Validate email
    const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    // Handle email input
    const handleEmailChange = (e) => {
        setEmail(e.target.value);
    };

    // Send OTP handler
    const handleSendOTP = async (e) => {
        e?.preventDefault();
        if (submittingRef.current) return;
        if (!isEmailValid) {
            toast.error('Please enter a valid email address');
            return;
        }

        submittingRef.current = true;
        setLoading(true);
        try {
            await sendOTP(email);
            setStep('otp');
            setResendTimer(30);
            setOtpDigits(['', '', '', '', '', '']);
            // Auto-focus first OTP input
            setTimeout(() => otpRefs.current[0]?.focus(), 300);
        } catch {
            // Error toast handled in AuthContext
        } finally {
            submittingRef.current = false;
            setLoading(false);
        }
    };

    // Resend OTP
    const handleResend = async () => {
        if (resendTimer > 0 || submittingRef.current) return;
        submittingRef.current = true;
        setLoading(true);
        try {
            await sendOTP(email);
            setResendTimer(30);
            setOtpDigits(['', '', '', '', '', '']);
            otpRefs.current[0]?.focus();
        } catch {
            // handled in context
        } finally {
            submittingRef.current = false;
            setLoading(false);
        }
    };

    // Verify OTP handler
    const verifyDigits = async (digits) => {
        if (submittingRef.current) return;
        const otp = digits.join('');
        if (otp.length !== 6) {
            toast.error('Please enter the complete 6-digit code');
            return;
        }

        submittingRef.current = true;
        setLoading(true);
        try {
            await verifyOTP(email, otp);
            navigate('/');
        } catch {
            // Error handled in context
        } finally {
            submittingRef.current = false;
            setLoading(false);
        }
    };

    const handleVerifyOTP = (e) => {
        e?.preventDefault();
        return verifyDigits(otpDigits);
    };
    // The last digit sends the code, whether typed or pasted.
    const submitWhenComplete = (digits) => { if (digits.every((d) => d !== '')) verifyDigits(digits); };

    // Handle OTP digit input with auto-focus
    const handleOtpChange = (index, value) => {
        // Only allow single digit
        const digit = value.replace(/\D/g, '').slice(-1);
        const newDigits = [...otpDigits];
        newDigits[index] = digit;
        setOtpDigits(newDigits);

        // Auto-focus next input
        if (digit && index < 5) {
            otpRefs.current[index + 1]?.focus();
        }
        if (digit) submitWhenComplete(newDigits);
    };

    // Handle backspace on OTP inputs
    const handleOtpKeyDown = useCallback((index, e) => {
        if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
            otpRefs.current[index - 1]?.focus();
        }
    }, [otpDigits]);

    // Handle OTP paste
    const handleOtpPaste = (e) => {
        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
        if (pasted.length > 0) {
            e.preventDefault();
            const newDigits = [...otpDigits];
            for (let i = 0; i < 6; i++) {
                newDigits[i] = pasted[i] || '';
            }
            setOtpDigits(newDigits);
            const focusIndex = Math.min(pasted.length, 5);
            otpRefs.current[focusIndex]?.focus();
            submitWhenComplete(newDigits);
        }
    };

    return (
        <div className="min-h-dvh flex items-center justify-center px-4 py-8 sm:p-4 bg-charcoal">
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                className="bg-charcoal w-full md:max-w-md rounded-3xl border border-gold/30 shadow-[0_0_40px_rgba(212,175,55,0.15)] relative flex flex-col overflow-hidden"
            >
                {/* Loading Overlay */}
                <AnimatePresence>
                    {(loading || authLoading) && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            role="status"
                            aria-busy="true"
                            className="absolute inset-0 bg-charcoal/95 backdrop-blur-md flex flex-col items-center justify-center z-50"
                        >
                            <Loader2 className="w-16 h-16 text-gold animate-spin mb-6" aria-hidden="true" />
                            <p className="text-xl font-bold text-gold tracking-wider font-serif">
                                {step === 'phone' ? 'Sending OTP...' : 'Verifying...'}
                            </p>
                            <p className="text-muted text-xs font-bold uppercase tracking-widest mt-2">Please wait</p>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Header */}
                <div className="p-6 sm:p-8 border-b border-white/10 text-center">
                    <h2 className="text-3xl sm:text-4xl font-serif font-black text-gold tracking-wide sm:tracking-wider uppercase">
                        {step === 'phone' ? (
                            <>SIGN <span className="text-gold">IN</span></>
                        ) : (
                            <>VERIFY <span className="text-gold">OTP</span></>
                        )}
                    </h2>
                    <p className="text-xs text-muted font-bold uppercase tracking-widest mt-1">
                        {step === 'phone' ? 'Welcome to DineXis' : `Code sent to ${email}`}
                    </p>
                </div>

                <div className="p-5 sm:p-8">
                    <AnimatePresence mode="wait">
                        {/* ======== STEP 1: PHONE INPUT ======== */}
                        {step === 'phone' && (
                            <motion.form
                                key="phone-step"
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: -20 }}
                                transition={{ duration: 0.3 }}
                                onSubmit={handleSendOTP}
                                className="space-y-6"
                            >
                                <div className="space-y-2">
                                    <label htmlFor="email-input" className="dx-label">Email Address</label>
                                    <div className="flex gap-2">
                                        {/* Email Input */}
                                        <div className="relative flex-1 min-w-0">
                                            <Mail className={`absolute left-4 top-1/2 -translate-y-1/2 transition-colors ${isEmailValid ? 'text-success' : 'text-muted'}`} size={20} />
                                            <input
                                                id="email-input"
                                                type="email"
                                                autoComplete="email"
                                                aria-describedby="email-hint"
                                                aria-invalid={email.length > 0 && !isEmailValid}
                                                className={`w-full pl-12 pr-4 py-4 bg-white/5 border rounded-2xl outline-none transition-all font-bold text-white placeholder:text-muted text-base sm:text-lg tracking-normal sm:tracking-wider min-h-[56px] ${isEmailValid ? 'border-success/50 focus:border-success' : 'border-white/10 focus:border-gold'}`}
                                                placeholder="alex@example.com"
                                                value={email}
                                                onChange={handleEmailChange}
                                                autoFocus
                                            />
                                        </div>
                                    </div>
                                    <p id="email-hint" className="text-xs text-muted font-medium ml-1 mt-1">
                                        {email.length > 0 && !isEmailValid
                                            ? <span role="alert" className="text-error">Enter a valid email address, e.g. alex@example.com</span>
                                            : 'Enter your email address to receive a verification code'}
                                    </p>
                                </div>

                                <button
                                    type="submit"
                                    disabled={!isEmailValid || loading}
                                    className={`w-full py-4 rounded-2xl font-bold text-lg transition-all flex items-center justify-center gap-3 shadow-xl ${(!isEmailValid || loading) ? 'bg-white/5 text-muted cursor-not-allowed border border-white/10' : 'bg-gold hover:opacity-90 text-charcoal hover:shadow-[0_0_20px_rgba(212,175,55,0.4)] active:scale-[0.98]'}`}
                                >
                                    {loading ? 'Sending code...' : 'Send OTP'}
                                    <ArrowRight size={20} aria-hidden="true" />
                                </button>
                            </motion.form>
                        )}

                        {/* ======== STEP 2: OTP VERIFICATION ======== */}
                        {step === 'otp' && (
                            <motion.form
                                key="otp-step"
                                initial={{ opacity: 0, x: 20 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 20 }}
                                transition={{ duration: 0.3 }}
                                onSubmit={handleVerifyOTP}
                                className="space-y-6"
                            >
                                {/* Back button */}
                                <button
                                    type="button"
                                    onClick={() => setStep('phone')}
                                    className="flex items-center gap-2 min-h-[44px] px-2 -ml-2 text-muted hover:text-gold transition-colors text-sm font-bold"
                                >
                                    <ChevronLeft size={16} />
                                    Change Email
                                </button>

                                {/* OTP Input Grid */}
                                <div className="space-y-2">
                                    <span id="otp-label" className="dx-label">Enter 6-Digit Code</span>
                                    <div role="group" aria-labelledby="otp-label" className="flex gap-1.5 sm:gap-2 justify-center max-w-full">
                                        {otpDigits.map((digit, idx) => (
                                            <input
                                                key={idx}
                                                ref={el => otpRefs.current[idx] = el}
                                                type="text"
                                                aria-label={`Digit ${idx + 1} of 6`}
                                                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                                                inputMode="numeric"
                                                maxLength={1}
                                                value={digit}
                                                onChange={(e) => handleOtpChange(idx, e.target.value)}
                                                onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                                                onPaste={idx === 0 ? handleOtpPaste : undefined}
                                                className={`flex-1 min-w-0 max-w-12 h-14 sm:w-14 sm:h-16 sm:flex-none text-center text-xl sm:text-2xl font-black bg-white/5 border rounded-2xl outline-none transition-all text-white focus:border-gold focus:shadow-[0_0_15px_rgba(212,175,55,0.2)] ${digit ? 'border-gold/50' : 'border-white/10'}`}
                                            />
                                        ))}
                                    </div>
                                </div>

                                {/* Resend Timer */}
                                <div className="text-center">
                                    {resendTimer > 0 ? (
                                        <p className="text-xs text-muted font-bold">
                                            Resend OTP in <span className="text-gold">{resendTimer}s</span>
                                        </p>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={handleResend}
                                            disabled={loading}
                                            className="flex items-center gap-2 min-h-[44px] px-3 text-gold hover:text-gold transition-colors text-xs font-bold uppercase tracking-widest mx-auto"
                                        >
                                            <RefreshCw size={12} />
                                            Resend Code
                                        </button>
                                    )}
                                </div>

                                {/* Verify Button */}
                                <button
                                    type="submit"
                                    disabled={otpDigits.some(d => !d) || loading}
                                    className={`w-full py-4 rounded-2xl font-bold text-lg transition-all flex items-center justify-center gap-3 shadow-xl ${(otpDigits.some(d => !d) || loading) ? 'bg-white/5 text-muted cursor-not-allowed border border-white/10' : 'bg-gold hover:opacity-90 text-charcoal hover:shadow-[0_0_20px_rgba(212,175,55,0.4)] active:scale-[0.98]'}`}
                                >
                                    {loading ? 'Verifying...' : 'Verify & Continue'}
                                    <Shield size={20} aria-hidden="true" />
                                </button>

                                <p className="text-[10px] text-center text-muted uppercase tracking-widest px-4 leading-relaxed">
                                    Check your email for the 6-digit verification code.
                                    {import.meta.env.DEV && ' (Dev: Check server console)'}
                                </p>
                            </motion.form>
                        )}
                    </AnimatePresence>
                </div>

                {/* Footer */}
                <div className="bg-white/5 py-4 border-t border-white/10 flex flex-wrap justify-between items-center gap-x-4 gap-y-2 text-[10px] font-black uppercase tracking-wide sm:tracking-widest text-muted px-5 sm:px-8">
                    <span className="flex items-center gap-2 text-success">
                        <span className="w-1.5 h-1.5 bg-success rounded-full animate-pulse shadow-[0_0_5px_currentColor]"></span>
                        Secure Connection
                    </span>
                    <span>DineXis</span>
                </div>
            </motion.div>
        </div>
    );
};

export default SignIn;
