import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { CircleCheck } from 'lucide-react';
import ThemeButton from '../components/ThemeButton';
import { Field, Notice } from '../components/ui';

// First-time rider account setup. Step 1 checks the emailed 6-digit code,
// step 2 sets a password. Login link/redirect use router paths, so they stay
// inside this app's deployed subpath (/rider/).
const StaffSetup = () => {
    const { t } = useTranslation();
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
    const [errors, setErrors] = useState({});

    useEffect(() => () => {
        if (redirectTimer.current) clearTimeout(redirectTimer.current);
    }, []);

    const clearError = (field) => setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));

    const passwordRules = [
        { label: t('At least 12 characters'), met: password.length >= 12 },
        { label: t('Uppercase and lowercase letters'), met: /[A-Z]/.test(password) && /[a-z]/.test(password) },
        { label: t('A number and a symbol (for example @ $ ! % * ? &)'), met: /\d/.test(password) && /[@$!%*?&]/.test(password) },
    ];

    const handleVerifyOTP = async (e) => {
        e.preventDefault();
        if (loading) return;
        const nextErrors = {};
        if (!email.trim()) nextErrors.email = t('Enter the email address from your invitation.');
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nextErrors.email = t('Enter a valid email address.');
        if (otp.length !== 6) nextErrors.otp = t('Enter the 6-digit code from your email.');
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;

        setLoading(true);
        try {
            const { data } = await api.post('/auth/staff/verify-otp', { email: email.trim(), otp });
            toast.success(data.message || t('Code checked'));
            setErrors({});
            setStep(2);
        } catch (error) {
            const message = error.response?.data?.message || t('Code could not be verified. Check the code and retry.');
            setErrors({ form: message });
        } finally {
            setLoading(false);
        }
    };

    const handleSetupPassword = async (e) => {
        e.preventDefault();
        if (loading || done) return;
        const nextErrors = {};
        if (!passwordRules.every((rule) => rule.met)) {
            nextErrors.password = t('Password must meet all the rules below.');
        }
        if (!confirmPassword) nextErrors.confirmPassword = t('Enter the password again.');
        else if (password !== confirmPassword) nextErrors.confirmPassword = t('Passwords do not match.');
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;

        setLoading(true);
        try {
            await api.post('/auth/staff/setup-password', { email: email.trim(), otp, password });
            setDone(true);
            toast.success(t('Your account is ready'));
            redirectTimer.current = setTimeout(() => navigate('/login'), 1500);
        } catch (error) {
            const message = error.response?.data?.message || t('Account could not be set up. Please retry.');
            setErrors({ form: message });
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="relative min-h-dvh flex items-center justify-center px-5 pt-24 pb-10">
            <ThemeButton className="!absolute top-[calc(1.25rem+env(safe-area-inset-top))] end-5 z-10" />
            <div className="w-full max-w-[480px] space-y-5">
                <h1 className="dx-title !text-[2rem]">{t('Set up your rider account')}</h1>
                <div aria-hidden="true" className="flex gap-1.5"><span className="flex-1 h-2 rounded-full bg-brand" /><span className={`flex-1 h-2 rounded-full transition-colors duration-300 ${step === 2 ? 'bg-brand' : 'bg-sand'}`} /></div>
                <p className="dx-text">{step === 1 ? t('Step 1 of 2: enter your code') : t('Step 2 of 2: choose a password')}</p>
                {errors.form && <Notice kind="error">{errors.form}</Notice>}
                {done && <Notice kind="success">{t('Your account is ready. Taking you to sign in…')}</Notice>}
                {step === 1 ? (
                    <form key="code" onSubmit={handleVerifyOTP} noValidate className="space-y-5">
                        <Field label={t('Email')} dir="ltr" type="email" required autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); clearError('email'); }} error={errors.email} hint={t('Use the address your invitation was sent to.')} />
                        <Field label={t('6-digit code')} dir="ltr" required inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={otp} onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '')); clearError('otp'); }} error={errors.otp} hint={t('The code is in the invitation email.')} />
                        <button type="submit" disabled={loading} aria-busy={loading} className="dx-btn-primary dx-big">{loading ? t('Checking…') : t('Check code')}</button>
                        <Link to="/login" className="dx-link w-full">{t('Already set up? Sign in')}</Link>
                    </form>
                ) : (
                    <form key="password" onSubmit={handleSetupPassword} noValidate className="space-y-5">
                        <Field label={t('New password')} dir="ltr" type="password" required autoComplete="new-password" value={password} onChange={(e) => { setPassword(e.target.value); clearError('password'); }} error={errors.password} />
                        <ul aria-label={t('Password rules')} className="space-y-1.5 text-[15px]">
                            {passwordRules.map((rule) => <li key={rule.label} className={`flex items-center gap-2 ${rule.met ? 'text-ok' : 'text-soft'}`}><CircleCheck className="w-5 h-5 shrink-0" aria-hidden="true" />{rule.label}<span className="sr-only">{` (${rule.met ? t('done') : t('not yet')})`}</span></li>)}
                        </ul>
                        <Field label={t('New password again')} dir="ltr" type="password" required autoComplete="new-password" value={confirmPassword} onChange={(e) => { setConfirmPassword(e.target.value); clearError('confirmPassword'); }} error={errors.confirmPassword} />
                        <button type="submit" disabled={loading || done} aria-busy={loading} className="dx-btn-primary dx-big">{loading ? t('Saving…') : t('Create account')}</button>
                        <button type="button" onClick={() => { setStep(1); setErrors({}); }} disabled={loading || done} className="dx-link w-full">{t('Back to the code')}</button>
                    </form>
                )}
            </div>
        </main>
    );
};

export default StaffSetup;
