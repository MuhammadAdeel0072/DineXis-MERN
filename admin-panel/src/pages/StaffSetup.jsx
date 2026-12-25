import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import toast from 'react-hot-toast';
import { ShieldCheck, Mail, Lock, CheckCircle, ArrowRight, RefreshCw, KeyRound, ArrowLeft } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import { motion, AnimatePresence } from 'framer-motion';

const StaffSetup = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const [step, setStep] = useState(1); // 1: code, 2: password
    const [loading, setLoading] = useState(false);
    const [formError, setFormError] = useState('');
    const [fieldErrors, setFieldErrors] = useState({});

    const [email, setEmail] = useState(searchParams.get('email') || '');
    const [otp, setOtp] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const passwordChecks = [
        { label: 'At least 8 characters', ok: password.length >= 8 },
        { label: 'Uppercase and lowercase letters', ok: /[A-Z]/.test(password) && /[a-z]/.test(password) },
        { label: 'A number and a special character (@ $ ! % * ? &)', ok: /\d/.test(password) && /[@$!%*?&]/.test(password) }
    ];

    const handleVerifyOTP = async (e) => {
        e.preventDefault();
        if (loading) return;
        const errors = {};
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = 'Enter the email address your invitation was sent to.';
        if (otp.length !== 6) errors.otp = 'Enter the 6-digit code from your email.';
        setFieldErrors(errors);
        if (Object.keys(errors).length) return;

        setLoading(true);
        setFormError('');
        try {
            const { data } = await api.post('/auth/staff/verify-otp', { email: email.trim(), otp });
            toast.success(data.message || 'Code verified. Now choose your password.');
            setStep(2);
        } catch (error) {
            const message = error.response?.data?.message || 'The code could not be verified. Check it and try again.';
            setFormError(message);
            toast.error(message);
        } finally {
            setLoading(false);
        }
    };

    const handleSetupPassword = async (e) => {
        e.preventDefault();
        if (loading) return;
        const errors = {};
        if (!passwordChecks.every((c) => c.ok)) errors.password = 'Your password does not meet all the requirements below.';
        if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match. Type the same password in both boxes.';
        setFieldErrors(errors);
        if (Object.keys(errors).length) return;

        setLoading(true);
        setFormError('');
        try {
            const { data } = await api.post('/auth/staff/setup-password', { email: email.trim(), otp, password });
            toast.success('Account ready. Taking you to your sign-in page…');
            // Production serves each staff app under its own subpath
            // (/admin, /chef, /rider). Chef/rider are separate apps, so a
            // full-page navigation is required; admin stays in this app and
            // navigate() already respects the /admin basename.
            setTimeout(() => {
                const role = data.role?.toLowerCase();
                if (role === 'rider') window.location.href = '/rider';
                else if (role === 'chef') window.location.href = '/chef';
                else navigate('/login');
            }, 1500);
        } catch (error) {
            const message = error.response?.data?.message || 'Account setup failed. Your entries are kept — try again.';
            setFormError(message);
            toast.error(message);
            setLoading(false);
        }
    };

    const field = ({ id, label, icon: Icon, error, hint, ...inputProps }) => (
        <div className="space-y-2">
            <label htmlFor={id} className="dx-label !mb-0 ml-1">
                {label} <span className="text-error normal-case tracking-normal">*<span className="sr-only"> (required)</span></span>
            </label>
            <div className="relative group/input">
                <Icon aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-muted group-focus-within/input:text-gold transition-colors" size={20} />
                <input
                    id={id}
                    name={id}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
                    className={`dx-input !rounded-2xl !py-4 !pl-12 font-medium placeholder:text-muted/60 ${error ? '!border-error/60' : ''}`}
                    {...inputProps}
                />
            </div>
            {error ? (
                <p id={`${id}-error`} role="alert" className="text-xs font-semibold text-error ml-1">{error}</p>
            ) : hint ? (
                <p id={`${id}-hint`} className="text-xs text-muted ml-1">{hint}</p>
            ) : null}
        </div>
    );

    return (
        <main className="relative min-h-dvh bg-charcoal flex items-center justify-center px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] font-sans">
            <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10"><ThemeToggle /></div>
            <div className="w-full max-w-[calc(100vw-2rem)] sm:max-w-md min-w-0 bg-surface border border-white/5 rounded-[2rem] p-5 sm:p-10 shadow-2xl relative overflow-hidden group">
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-gold/10 rounded-full blur-[80px]" aria-hidden="true"></div>
                <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-crimson/10 rounded-full blur-[80px]" aria-hidden="true"></div>

                <div className="text-center mb-8 relative">
                    <div className="w-16 h-16 bg-gold/10 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-gold/20 rotate-3 group-hover:rotate-6 transition-transform">
                        <ShieldCheck className="text-gold" size={32} aria-hidden="true" />
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-soft-white tracking-tight mb-2 break-words">Set up your <span className="text-gold">staff account</span></h1>
                    <p className="text-sm text-muted">
                        {step === 1 ? 'Step 1 of 2 — enter the code we emailed you' : 'Step 2 of 2 — choose your password'}
                    </p>
                    <div className="flex gap-2 justify-center mt-4" aria-hidden="true">
                        {[1, 2].map((n) => (
                            <span key={n} className={`h-1.5 w-12 rounded-full ${step >= n ? 'bg-gold' : 'bg-white/10'}`} />
                        ))}
                    </div>
                </div>

                {formError && (
                    <p role="alert" className="dx-alert-error !py-3 text-sm mb-6 relative">{formError}</p>
                )}

                <AnimatePresence mode="wait">
                    {step === 1 ? (
                        <motion.form
                            key="step1"
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 20 }}
                            onSubmit={handleVerifyOTP}
                            noValidate
                            className="space-y-6 relative"
                        >
                            {field({
                                id: 'setup-email',
                                label: 'Email address',
                                icon: Mail,
                                error: fieldErrors.email,
                                type: 'email',
                                autoComplete: 'email',
                                value: email,
                                onChange: (e) => setEmail(e.target.value),
                                required: true,
                                placeholder: 'your@email.com'
                            })}
                            {field({
                                id: 'setup-otp',
                                label: 'Verification code',
                                icon: KeyRound,
                                error: fieldErrors.otp,
                                hint: 'The 6-digit code was sent to your email when your account was created.',
                                type: 'text',
                                inputMode: 'numeric',
                                autoComplete: 'one-time-code',
                                maxLength: 6,
                                value: otp,
                                onChange: (e) => setOtp(e.target.value.replace(/\D/g, '')),
                                required: true,
                                placeholder: '••••••'
                            })}

                            <button
                                type="submit"
                                disabled={loading}
                                aria-busy={loading || undefined}
                                className="dx-btn-primary w-full !py-4 !rounded-full uppercase tracking-widest text-sm"
                            >
                                {loading ? <><RefreshCw className="w-5 h-5 animate-spin" aria-hidden="true" /><span>Checking code…</span></> : (
                                    <>
                                        Verify code
                                        <ArrowRight size={20} aria-hidden="true" />
                                    </>
                                )}
                            </button>
                        </motion.form>
                    ) : (
                        <motion.form
                            key="step2"
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            onSubmit={handleSetupPassword}
                            noValidate
                            className="space-y-6 relative"
                        >
                            {field({
                                id: 'setup-password',
                                label: 'New password',
                                icon: Lock,
                                error: fieldErrors.password,
                                type: 'password',
                                autoComplete: 'new-password',
                                value: password,
                                onChange: (e) => setPassword(e.target.value),
                                required: true,
                                placeholder: 'Create a password'
                            })}
                            {field({
                                id: 'setup-confirm-password',
                                label: 'Confirm password',
                                icon: Lock,
                                error: fieldErrors.confirmPassword,
                                type: 'password',
                                autoComplete: 'new-password',
                                value: confirmPassword,
                                onChange: (e) => setConfirmPassword(e.target.value),
                                required: true,
                                placeholder: 'Type the password again'
                            })}

                            <div className="p-4 bg-white/[0.02] border border-white/5 rounded-xl space-y-2">
                                <p className="text-xs font-bold text-muted uppercase tracking-wider">Your password must have:</p>
                                <ul className="space-y-1.5">
                                    {passwordChecks.map((check) => (
                                        <li key={check.label} className={`text-xs flex items-center gap-2 ${check.ok ? 'text-success' : 'text-muted'}`}>
                                            <CheckCircle size={14} aria-hidden="true" />
                                            {check.label}
                                            <span className="sr-only">{check.ok ? '(done)' : '(not yet)'}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                aria-busy={loading || undefined}
                                className="dx-btn-primary w-full !py-4 !rounded-full uppercase tracking-widest text-sm"
                            >
                                {loading ? <><RefreshCw className="w-5 h-5 animate-spin" aria-hidden="true" /><span>Setting up…</span></> : (
                                    <>
                                        Finish setup
                                        <ShieldCheck size={20} aria-hidden="true" />
                                    </>
                                )}
                            </button>
                            <button
                                type="button"
                                onClick={() => { setStep(1); setFormError(''); setFieldErrors({}); }}
                                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 text-xs font-bold text-muted hover:text-gold uppercase tracking-[0.2em] transition-colors"
                            >
                                <ArrowLeft size={16} aria-hidden="true" /> Back to code step
                            </button>
                        </motion.form>
                    )}
                </AnimatePresence>

                <div className="mt-8 pt-6 border-t border-white/5 text-center relative">
                    <button
                        type="button"
                        onClick={() => navigate('/login')}
                        className="min-h-[44px] px-3 text-xs font-bold text-muted hover:text-gold uppercase tracking-[0.2em] transition-colors"
                    >
                        Already set up? <span className="text-gold underline decoration-gold/40 underline-offset-4">Sign in</span>
                    </button>
                </div>
            </div>
        </main>
    );
};

export default StaffSetup;
