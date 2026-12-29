import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import toast from 'react-hot-toast';
import { ShieldCheck, Mail, Lock, CheckCircle, ArrowRight, ArrowLeft, Smartphone, Eye, EyeOff } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';

// First-time rider account setup. Step 1 checks the emailed 6-digit code,
// step 2 sets a password. Login link/redirect use router paths, so they stay
// inside this app's deployed subpath (/rider/).
const StaffSetup = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const [step, setStep] = useState(1);
    const [loading, setLoading] = useState(false);
    const [done, setDone] = useState(false);
    const redirectTimer = useRef(null);

    const [email, setEmail] = useState(searchParams.get('email') || '');
    const [otp, setOtp] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [errors, setErrors] = useState({});

    useEffect(() => () => {
        if (redirectTimer.current) clearTimeout(redirectTimer.current);
    }, []);

    const clearError = (field) => setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));

    const passwordRules = [
        { label: 'At least 12 characters', met: password.length >= 12 },
        { label: 'Uppercase and lowercase letters', met: /[A-Z]/.test(password) && /[a-z]/.test(password) },
        { label: 'A number and a symbol (for example @ $ ! % * ? &)', met: /\d/.test(password) && /[@$!%*?&]/.test(password) },
    ];

    const handleVerifyOTP = async (e) => {
        e.preventDefault();
        if (loading) return;
        const nextErrors = {};
        if (!email.trim()) nextErrors.email = 'Enter the email address from your invitation.';
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nextErrors.email = 'Enter a valid email address.';
        if (otp.length !== 6) nextErrors.otp = 'Enter the 6-digit code from your email.';
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;

        setLoading(true);
        try {
            const { data } = await api.post('/auth/staff/verify-otp', { email: email.trim(), otp });
            toast.success(data.message || 'Code verified.');
            setErrors({});
            setStep(2);
        } catch (error) {
            const message = error.response?.data?.message || 'Code could not be verified. Check the code and retry.';
            setErrors({ form: message });
            toast.error(message);
        } finally {
            setLoading(false);
        }
    };

    const handleSetupPassword = async (e) => {
        e.preventDefault();
        if (loading || done) return;
        const nextErrors = {};
        if (!passwordRules.every((rule) => rule.met)) {
            nextErrors.password = 'Password must meet all the rules below.';
        }
        if (!confirmPassword) nextErrors.confirmPassword = 'Enter the password again.';
        else if (password !== confirmPassword) nextErrors.confirmPassword = 'Passwords do not match.';
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;

        setLoading(true);
        try {
            await api.post('/auth/staff/setup-password', { email: email.trim(), otp, password });
            setDone(true);
            toast.success('Account set up. Taking you to login…');
            redirectTimer.current = setTimeout(() => navigate('/login'), 1500);
        } catch (error) {
            const message = error.response?.data?.message || 'Account could not be set up. Please retry.';
            setErrors({ form: message });
            toast.error(message);
        } finally {
            setLoading(false);
        }
    };

    const fieldClass = 'dx-input pl-12 min-h-[52px]';

    return (
        <main className="relative min-h-dvh bg-charcoal flex items-center justify-center p-4 sm:p-6 font-sans">
            <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10"><ThemeToggle /></div>
            <div className="w-full max-w-md bg-surface border border-white/10 rounded-[2rem] p-5 sm:p-10 shadow-2xl relative overflow-hidden min-w-0">
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-gold/10 rounded-full blur-[80px]" aria-hidden="true"></div>
                <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-crimson/10 rounded-full blur-[80px]" aria-hidden="true"></div>

                <div className="text-center mb-8 relative">
                    <div className="w-16 h-16 bg-gold/10 rounded-2xl flex items-center justify-center mx-auto mb-5 border border-gold/20">
                        <ShieldCheck className="text-gold" size={32} aria-hidden="true" />
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-soft-white tracking-tight mb-2 break-words">
                        Set up your <span className="text-gold">rider account</span>
                    </h1>
                    <p className="text-sm text-muted">
                        {step === 1
                            ? 'Enter your email and the 6-digit code we sent you.'
                            : 'Choose a password for your account.'}
                    </p>
                    <ol className="flex items-center justify-center gap-2 mt-5 text-sm font-semibold" aria-label="Setup progress">
                        <li aria-current={step === 1 ? 'step' : undefined} className={`dx-badge ${step === 1 ? 'dx-badge-gold' : 'dx-badge-success'}`}>
                            Step 1: Code
                        </li>
                        <li aria-hidden="true" className="text-muted">→</li>
                        <li aria-current={step === 2 ? 'step' : undefined} className={`dx-badge ${step === 2 ? 'dx-badge-gold' : ''}`}>
                            Step 2: Password
                        </li>
                    </ol>
                </div>

                {errors.form && (
                    <p role="alert" className="dx-alert-error text-sm mb-5 relative">{errors.form}</p>
                )}
                {done && (
                    <p role="status" className="dx-alert-success text-sm mb-5 relative">
                        <CheckCircle className="w-5 h-5 text-success shrink-0" aria-hidden="true" />
                        Account set up. Taking you to login…
                    </p>
                )}

                {step === 1 ? (
                    <form onSubmit={handleVerifyOTP} noValidate className="space-y-5 relative">
                        <div>
                            <label htmlFor="setup-email" className="dx-label">
                                Email address <span aria-hidden="true" className="text-error">*</span>
                            </label>
                            <div className="relative">
                                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-muted pointer-events-none" size={20} aria-hidden="true" />
                                <input
                                    id="setup-email"
                                    name="email"
                                    type="email"
                                    value={email}
                                    onChange={(e) => { setEmail(e.target.value); clearError('email'); }}
                                    required
                                    autoComplete="email"
                                    aria-invalid={!!errors.email}
                                    aria-describedby={errors.email ? 'setup-email-error' : 'setup-email-hint'}
                                    className={fieldClass}
                                    placeholder="rider@example.com"
                                />
                            </div>
                            {errors.email
                                ? <p id="setup-email-error" className="dx-field-error">{errors.email}</p>
                                : <p id="setup-email-hint" className="dx-hint">Use the email address your invitation was sent to.</p>}
                        </div>

                        <div>
                            <label htmlFor="setup-otp" className="dx-label">
                                6-digit code <span aria-hidden="true" className="text-error">*</span>
                            </label>
                            <div className="relative">
                                <Smartphone className="absolute left-4 top-1/2 -translate-y-1/2 text-muted pointer-events-none" size={20} aria-hidden="true" />
                                <input
                                    id="setup-otp"
                                    name="otp"
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]{6}"
                                    maxLength={6}
                                    value={otp}
                                    onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '')); clearError('otp'); }}
                                    required
                                    autoComplete="one-time-code"
                                    aria-invalid={!!errors.otp}
                                    aria-describedby={errors.otp ? 'setup-otp-error' : 'setup-otp-hint'}
                                    className={`${fieldClass} font-bold tracking-[0.35em] sm:tracking-[0.5em] pr-2`}
                                    placeholder="123456"
                                />
                            </div>
                            {errors.otp
                                ? <p id="setup-otp-error" className="dx-field-error">{errors.otp}</p>
                                : <p id="setup-otp-hint" className="dx-hint">The code is in the invitation email.</p>}
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            aria-busy={loading}
                            className="dx-btn dx-btn-primary w-full min-h-[52px]"
                        >
                            {loading ? 'Checking code…' : (<>Check code <ArrowRight size={20} aria-hidden="true" /></>)}
                        </button>

                        <p className="text-center text-sm text-muted">
                            Already set up?{' '}
                            <Link to="/login" className="inline-flex items-center min-h-[48px] px-2 font-bold text-gold underline underline-offset-4">
                                Go to login
                            </Link>
                        </p>
                    </form>
                ) : (
                    <form onSubmit={handleSetupPassword} noValidate className="space-y-5 relative">
                        <div>
                            <label htmlFor="setup-password" className="dx-label">
                                New password <span aria-hidden="true" className="text-error">*</span>
                            </label>
                            <div className="relative">
                                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-muted pointer-events-none" size={20} aria-hidden="true" />
                                <input
                                    id="setup-password"
                                    name="password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={password}
                                    onChange={(e) => { setPassword(e.target.value); clearError('password'); }}
                                    required
                                    autoComplete="new-password"
                                    aria-invalid={!!errors.password}
                                    aria-describedby={errors.password ? 'setup-password-error setup-password-rules' : 'setup-password-rules'}
                                    className={`${fieldClass} pr-14`}
                                    placeholder="Create a password"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((p) => !p)}
                                    aria-pressed={showPassword}
                                    aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] flex items-center justify-center text-muted hover:text-gold"
                                >
                                    {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                                </button>
                            </div>
                            {errors.password && <p id="setup-password-error" className="dx-field-error">{errors.password}</p>}
                            <ul id="setup-password-rules" className="mt-3 space-y-1.5 text-sm" aria-label="Password rules">
                                {passwordRules.map((rule) => (
                                    <li key={rule.label} className={`flex items-center gap-2 ${rule.met ? 'text-success' : 'text-muted'}`}>
                                        <CheckCircle size={16} aria-hidden="true" />
                                        <span>{rule.label} — {rule.met ? 'done' : 'not yet'}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <div>
                            <label htmlFor="setup-confirm-password" className="dx-label">
                                Confirm password <span aria-hidden="true" className="text-error">*</span>
                            </label>
                            <div className="relative">
                                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-muted pointer-events-none" size={20} aria-hidden="true" />
                                <input
                                    id="setup-confirm-password"
                                    name="confirmPassword"
                                    type={showConfirm ? 'text' : 'password'}
                                    value={confirmPassword}
                                    onChange={(e) => { setConfirmPassword(e.target.value); clearError('confirmPassword'); }}
                                    required
                                    autoComplete="new-password"
                                    aria-invalid={!!errors.confirmPassword}
                                    aria-describedby={errors.confirmPassword ? 'setup-confirm-error' : undefined}
                                    className={`${fieldClass} pr-14`}
                                    placeholder="Enter the password again"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowConfirm((p) => !p)}
                                    aria-pressed={showConfirm}
                                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] flex items-center justify-center text-muted hover:text-gold"
                                >
                                    {showConfirm ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                                </button>
                            </div>
                            {errors.confirmPassword && <p id="setup-confirm-error" className="dx-field-error">{errors.confirmPassword}</p>}
                        </div>

                        <button
                            type="submit"
                            disabled={loading || done}
                            aria-busy={loading}
                            className="dx-btn dx-btn-primary w-full min-h-[52px]"
                        >
                            {loading ? 'Creating account…' : done ? 'Account created' : (<>Create account <ShieldCheck size={20} aria-hidden="true" /></>)}
                        </button>

                        <button
                            type="button"
                            onClick={() => { setStep(1); setErrors({}); }}
                            disabled={loading || done}
                            className="dx-btn dx-btn-ghost w-full"
                        >
                            <ArrowLeft size={18} aria-hidden="true" /> Back to code step
                        </button>
                    </form>
                )}
            </div>
        </main>
    );
};

export default StaffSetup;
