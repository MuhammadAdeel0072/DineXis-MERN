import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import burger from '../assets/art/burger.webp';
import Logo from '../components/Logo';
import ThemeButton from '../components/ThemeButton';
import { ActionBar } from '../components/ui';
import { useAuth } from '../hooks/useAuth';

const SignIn = () => {
    const { sendOTP, verifyOTP, isSignedIn } = useAuth();
    const navigate = useNavigate();
    // Back to the page that asked for it. Only pages of this app.
    const from = useLocation().state?.from;
    const next = typeof from === 'string' && /^\/(?!\/)/.test(from) ? from : '/';

    // 'email' or 'otp'
    const [step, setStep] = useState('email');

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

    // At once: after a delay, the cursor would jump away from a digit being typed.
    useEffect(() => { if (step === 'otp') otpRefs.current[0]?.focus(); }, [step]);

    // Redirect if already signed in
    useEffect(() => {
        if (isSignedIn) {
            navigate(next, { replace: true });
        }
    }, [isSignedIn, navigate, next]);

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
            navigate(next, { replace: true });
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
        <div className="w-full max-w-[470px] mx-auto px-5 pb-8 md:pb-16">
            <ThemeButton className="md:!hidden !absolute top-[calc(1rem+env(safe-area-inset-top))] right-5 z-10" />
            {step === 'email' ? (
                <form key="email" onSubmit={handleSendOTP} noValidate className="dx-rise pt-8 md:pt-2">
                    <img src={burger} alt="" className="w-[250px] md:w-[280px] mx-auto mb-7" />
                    <Logo />
                    <h1 className="dx-title mt-3">Sign in or join</h1>
                    <p className="dx-help mt-2 mb-6">We email you a six-digit code. No password to remember.</p>
                    <label htmlFor="email-input" className="dx-label">Email</label>
                    <input
                        id="email-input" type="email" autoComplete="email" inputMode="email" className="dx-input" placeholder="name@example.com"
                        aria-invalid={email.length > 0 && !isEmailValid} aria-describedby="email-hint" value={email} onChange={handleEmailChange}
                    />
                    <p id="email-hint" aria-live="polite" className="text-sm text-danger min-h-[1.25rem] mt-1.5">{email.length > 5 && !isEmailValid ? 'Enter the whole address, for example name@example.com.' : ''}</p>
                    <button type="submit" disabled={!isEmailValid || loading} className="dx-btn-primary w-full mt-2">{loading ? 'Sending the code…' : 'Send code'}</button>
                    <p className="text-center mt-3"><Link to="/menu" className="dx-link px-4">Browse without signing in</Link></p>
                </form>
            ) : (
                <form key="otp" onSubmit={handleVerifyOTP} noValidate className="dx-rise pt-4 md:pt-8">
                    <button type="button" onClick={() => setStep('email')} aria-label="Back, use another email" className="dx-touch -ml-3 inline-flex items-center justify-center rounded-full hover:bg-tint"><ChevronLeft className="w-6 h-6" aria-hidden="true" /></button>
                    <h1 className="dx-title mt-4">Check your email</h1>
                    <p className="dx-help mt-3 mb-5 dx-break">Code sent to {email}{import.meta.env.DEV && ' (in development: see the server log)'}</p>
                    <div role="group" aria-label="Six-digit code" className="flex gap-2.5">
                        {otpDigits.map((digit, idx) => (
                            <input
                                key={idx} ref={(el) => { otpRefs.current[idx] = el; }} type="text" inputMode="numeric" maxLength={1}
                                aria-label={`Digit ${idx + 1} of 6`} autoComplete={idx === 0 ? 'one-time-code' : 'off'} value={digit}
                                onChange={(e) => handleOtpChange(idx, e.target.value)} onKeyDown={(e) => handleOtpKeyDown(idx, e)} onPaste={idx === 0 ? handleOtpPaste : undefined}
                                className="dx-input flex-1 px-0 h-[62px] text-center !text-2xl font-bold"
                            />
                        ))}
                    </div>
                    <div className="min-h-[44px] mt-3 flex items-center">
                        {resendTimer > 0 ? <p className="text-sm text-soft">Send a new code in 0:{String(resendTimer).padStart(2, '0')}</p> : <button type="button" onClick={handleResend} disabled={loading} className="dx-link">Send a new code</button>}
                    </div>
                    <ActionBar className="md:mt-6"><button type="submit" disabled={otpDigits.some((d) => !d) || loading} className="dx-btn-primary w-full">{loading ? 'Checking…' : 'Verify'}</button></ActionBar>
                </form>
            )}
        </div>
    );
};

export default SignIn;
