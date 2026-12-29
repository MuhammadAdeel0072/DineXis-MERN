import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Coffee, Lock, User, ShieldCheck, XCircle } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import { BrandLogo } from '../components/BrandingUtils';

const Login = () => {
    const { login } = useAuth();
    const navigate = useNavigate();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [code, setCode] = useState('');
    const [needsCode, setNeedsCode] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (loading) return; // prevent duplicate submits
        setLoading(true);
        setError('');
        const loadingToast = toast.loading('Logging in...');
        try {
            await login(email, password, needsCode ? code : undefined);
            toast.dismiss(loadingToast);
            toast.success('Signed in successfully.');
            navigate('/');
        } catch (err) {
            toast.dismiss(loadingToast);
            if (err.response?.data?.reason === 'two_step' && !needsCode) { setNeedsCode(true); return; }
            setCode('');
            const message = err.response?.data?.message || 'Login failed. Check your email and password and try again.';
            setError(message);
            toast.error(message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="relative min-h-dvh bg-charcoal flex items-center justify-center px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] font-sans">
            <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10"><ThemeToggle /></div>
            <div className="w-full max-w-[calc(100vw-2rem)] sm:max-w-md min-w-0 bg-surface border border-white/5 rounded-[2rem] p-5 sm:p-10 shadow-2xl relative overflow-hidden group">
                {/* Visual Background Elements */}
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-gold/10 rounded-full blur-[80px]"></div>
                <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-crimson/10 rounded-full blur-[80px]"></div>

                <div className="text-center mb-10 relative">
                    <div className="w-16 h-16 bg-gold/10 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-gold/20 rotate-3 group-hover:rotate-6 transition-transform">
                        <Coffee className="text-gold" size={32} />
                    </div>
                    <BrandLogo size="md" className="mb-2" />
                    <h1 className="text-xs font-medium text-muted uppercase tracking-[0.3em]">Restaurant Sign In</h1>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6 relative" aria-describedby={error ? 'login-error' : undefined}>
                    {error && (
                        <p id="login-error" role="alert" className="dx-alert-error !py-3 text-sm">{error}</p>
                    )}
                    <div className="space-y-2">
                        <label htmlFor="login-email" className="dx-label !mb-0 ml-1">Email address <span className="text-error normal-case tracking-normal">*<span className="sr-only"> (required)</span></span></label>
                        <div className="relative group/input">
                            <User className="absolute left-4 top-1/2 -translate-y-1/2 text-muted group-focus-within/input:text-gold transition-colors" size={20} />
                            <input
                                id="login-email"
                                name="email"
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                autoComplete="email"
                                className="w-full bg-white/[0.03] border border-white/10 rounded-2xl py-4 pl-12 pr-12 text-white font-medium placeholder:text-muted/60 focus:border-gold/50 focus:bg-white/[0.05] outline-none transition-all"
                                placeholder="you@example.com"
                            />
                            {email && (
                                <button
                                    type="button"
                                    aria-label="Clear email"
                                    onClick={() => setEmail('')}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 dx-touch inline-flex items-center justify-center text-muted/60 hover:text-crimson transition-colors"
                                >
                                    <XCircle size={18} />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label htmlFor="login-password" className="dx-label !mb-0 ml-1">Password <span className="text-error normal-case tracking-normal">*<span className="sr-only"> (required)</span></span></label>
                        <div className="relative group/input">
                            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-muted group-focus-within/input:text-gold transition-colors" size={20} />
                            <input
                                id="login-password"
                                name="password"
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                autoComplete="current-password"
                                className="w-full bg-white/[0.03] border border-white/10 rounded-2xl py-4 pl-12 pr-12 text-white font-medium placeholder:text-muted/60 focus:border-gold/50 focus:bg-white/[0.05] outline-none transition-all"
                                placeholder="••••••••"
                            />
                            {password && (
                                <button
                                    type="button"
                                    aria-label="Clear password"
                                    onClick={() => setPassword('')}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 dx-touch inline-flex items-center justify-center text-muted/60 hover:text-crimson transition-colors"
                                >
                                    <XCircle size={18} />
                                </button>
                            )}
                        </div>
                    </div>

                    {needsCode && (
                        <div className="space-y-2">
                            <label htmlFor="login-code" className="dx-label !mb-0 ml-1">Code from your authenticator app</label>
                            <input id="login-code" name="code" autoFocus required autoComplete="one-time-code" maxLength={24} value={code} onChange={(e) => setCode(e.target.value)} aria-describedby="login-code-help" className="dx-input" />
                            <p id="login-code-help" className="text-xs text-muted ml-1">Lost your phone? Enter one of your recovery codes.</p>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="dx-btn-primary w-full !py-4 !rounded-full uppercase tracking-widest text-sm"
                    >
                        {loading ? <><div className="w-5 h-5 border-2 border-charcoal/30 border-t-charcoal rounded-full animate-spin" aria-hidden="true"></div><span>Logging in…</span></> : (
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
                            className="min-h-[44px] max-w-full px-3 text-[11px] font-bold text-muted hover:text-gold uppercase tracking-[0.14em] sm:tracking-[0.2em] transition-colors break-words"
                        >
                            First time here? <span className="text-gold/60 underline decoration-gold/20 underline-offset-4">Sign-up</span>
                        </button>
                    </div>
                </form>

                <div className="mt-10 pt-6 border-t border-white/5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center text-xs font-bold text-muted uppercase tracking-widest">
                    <span>Secure sign-in</span>
                    <span className="w-1 h-1 bg-white/10 rounded-full"></span>
                    <span>Admin Panel</span>
                </div>
            </div>
        </main>
    );
};

export default Login;
