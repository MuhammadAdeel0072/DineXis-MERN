import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import toast from 'react-hot-toast';
import { Check, Circle } from 'lucide-react';
import Logo from '../components/Logo';
import ThemeButton from '../components/ThemeButton';
import { Card, Field, Notice } from '../components/ui';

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
        { label: 'At least 12 characters', ok: password.length >= 12 },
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

    return (
        <main className="relative min-h-dvh flex items-center justify-center px-5 pt-24 pb-10">
            <ThemeButton className="!absolute top-[calc(1.25rem+env(safe-area-inset-top))] right-5 z-10" />
            <div className="w-full max-w-[480px] space-y-5">
                <Logo className="text-2xl" />
                <h1 className="dx-title">Set up your staff account</h1>
                <div aria-hidden="true" className="flex gap-1.5"><span className={`flex-1 h-2 rounded-full ${step === 2 ? 'bg-ok' : 'bg-brand'}`} /><span className={`flex-1 h-2 rounded-full ${step === 2 ? 'bg-brand' : 'bg-sand'}`} /></div>
                <p className="text-soft">{step === 1 ? 'Step 1 of 2: enter the code we emailed you' : 'Step 2 of 2: choose your password'}</p>
                {formError && <Notice kind="error">{formError}</Notice>}
                {step === 1 ? (
                    <form key="code" onSubmit={handleVerifyOTP} noValidate className="space-y-5">
                        <Field label="Email address" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} error={fieldErrors.email} />
                        <Field label="Verification code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} error={fieldErrors.otp} hint="The 6-digit code was sent to your email when your account was created." />
                        <button type="submit" disabled={loading} aria-busy={loading} className="dx-btn-primary dx-big">{loading ? 'Checking code…' : 'Verify code'}</button>
                        <Link to="/login" className="dx-link w-full">Already set up? Sign in</Link>
                    </form>
                ) : (
                    <form key="password" onSubmit={handleSetupPassword} noValidate className="space-y-5">
                        <Field label="New password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} error={fieldErrors.password} />
                        <Field label="Confirm password" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} error={fieldErrors.confirmPassword} />
                        <Card title="Your password needs">
                            <ul className="space-y-2 text-[15px]">{passwordChecks.map((check) => <li key={check.label} className={`flex items-center gap-2.5 ${check.ok ? '' : 'text-soft'}`}>{check.ok ? <Check className="w-[18px] h-[18px] text-ok" aria-hidden="true" /> : <Circle className="w-[18px] h-[18px]" aria-hidden="true" />}{check.label}<span className="sr-only">{check.ok ? '(done)' : '(not yet)'}</span></li>)}</ul>
                        </Card>
                        <button type="submit" disabled={loading} aria-busy={loading} className="dx-btn-primary dx-big">{loading ? 'Setting up…' : 'Finish setup'}</button>
                        <button type="button" onClick={() => { setStep(1); setFormError(''); setFieldErrors({}); }} className="dx-link w-full">Back to the code</button>
                    </form>
                )}
            </div>
        </main>
    );
};

export default StaffSetup;
