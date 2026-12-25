import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Bike, Lock, User, ShieldCheck, XCircle } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import { useTranslation } from 'react-i18next';
import { BrandLogo } from '../components/BrandingUtils';

const Login = () => {
    const { t } = useTranslation();
    const { login } = useAuth();
    const navigate = useNavigate();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [formError, setFormError] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (loading) return; // prevent duplicate submits
        setFormError('');
        setLoading(true);
        const loadingToast = toast.loading('Signing in...');
        try {
            await login(email, password);
            toast.dismiss(loadingToast);
            toast.success('Welcome back, Rider.', { duration: 3000 });
            navigate('/');
        } catch (error) {
            toast.dismiss(loadingToast);
            const msg = error.response?.data?.message || 'Wrong email or password.';
            setFormError(msg);
            toast.error(msg, { duration: 4000 });
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="relative min-h-dvh bg-charcoal flex items-center justify-center p-4 sm:p-6 font-sans">
            <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10"><ThemeToggle /></div>
            <div className="w-full max-w-md bg-surface border border-white/10 rounded-[2rem] p-5 sm:p-10 shadow-2xl relative overflow-hidden min-w-0">
                {/* Visual Background Elements */}
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-gold/10 rounded-full blur-[80px]"></div>
                <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-crimson/10 rounded-full blur-[80px]"></div>

                <div className="text-center mb-10 relative">
                    <div className="w-16 h-16 bg-gold/10 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-gold/20 rotate-3 group-hover:rotate-6 transition-transform">
                        <Bike className="text-gold" size={32} />
                    </div>
                    <BrandLogo size="md" className="mb-2" />
                    <h1 className="text-xl font-bold text-soft-white">{t('rider_login', { defaultValue: 'Rider login' })}</h1>
                    <p className="text-sm text-muted mt-1">{t('signin_to_continue', { defaultValue: 'Sign in to continue' })}</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6 relative" aria-describedby={formError ? "login-error" : undefined}>
                    <div className="space-y-2">
                        <label htmlFor="rider-email" className="dx-label">Email address <span aria-hidden="true" className="text-error">*</span></label>
                        <div className="relative group/input">
                            <User className="absolute left-4 top-1/2 -translate-y-1/2 text-muted group-focus-within/input:text-gold transition-colors" size={20} />
                            <input
                                id="rider-email"
                                name="email"
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                autoComplete="username"
                                className="w-full min-h-[52px] bg-white/[0.03] border border-white/10 rounded-2xl py-4 pl-12 pr-12 text-white font-medium placeholder:text-white/10 focus:border-gold/50 focus:bg-white/[0.05] outline-none transition-all"
                                placeholder="you@example.com"
                            />
                            {email && (
                                <button
                                    type="button"
                                    onClick={() => setEmail('')}
                                    aria-label="Clear email" className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] flex items-center justify-center text-muted hover:text-crimson transition-colors"
                                >
                                    <XCircle size={18} />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label htmlFor="rider-password" className="dx-label">Password <span aria-hidden="true" className="text-error">*</span></label>
                        <div className="relative group/input">
                            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-muted group-focus-within/input:text-gold transition-colors" size={20} />
                            <input
                                id="rider-password"
                                name="password"
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                autoComplete="current-password"
                                className="w-full min-h-[52px] bg-white/[0.03] border border-white/10 rounded-2xl py-4 pl-12 pr-12 text-white font-medium placeholder:text-white/10 focus:border-gold/50 focus:bg-white/[0.05] outline-none transition-all"
                                placeholder="••••••••"
                            />
                            {password && (
                                <button
                                    type="button"
                                    onClick={() => setPassword('')}
                                    aria-label="Clear password" className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] flex items-center justify-center text-muted hover:text-crimson transition-colors"
                                >
                                    <XCircle size={18} />
                                </button>
                            )}
                        </div>
                    </div>

                    {formError && (
                        <p id="login-error" role="alert" className="dx-alert-error text-sm">{formError}</p>
                    )}
                    <button
                        type="submit"
                        disabled={loading}
                        aria-busy={loading}
                        className="w-full min-h-[52px] bg-gold hover:bg-yellow-400 text-[#0f1115] py-4 rounded-full font-bold uppercase tracking-widest text-sm transition-all shadow-xl shadow-gold/10 flex items-center justify-center gap-3 active:scale-[0.98] disabled:opacity-50"
                    >
                        {loading ? <div className="w-5 h-5 border-2 border-[#0f1115]/30 border-t-[#0f1115] rounded-full animate-spin"></div> : (
                            <>
                                <ShieldCheck size={20} />
                                Login
                            </>
                        )}
                    </button>
                    <div className="flex justify-center pt-2">
                        <button 
                            type="button"
                            onClick={() => navigate('/setup-account')}
                            className="min-h-[52px] px-3 py-2 text-xs font-bold text-muted hover:text-gold uppercase tracking-wide transition-colors text-center"
                        >
                            {t('first_time_setup', { defaultValue: 'First time here?' })} <span className="text-gold underline underline-offset-4">{t('sign_up', { defaultValue: 'Set up your account' })}</span>
                        </button>
                    </div>
                </form>

                <p className="mt-8 pt-6 border-t border-white/5 text-center text-sm text-muted">
                    Delivery riders only.
                </p>
            </div>
        </main>
    );
};

export default Login;
