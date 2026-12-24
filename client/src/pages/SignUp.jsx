import { useState, useEffect } from 'react';
import { Loader2, ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';

/**
 * NOTE: this page is not currently linked from the router (customers sign
 * in with an email one-time code on /signin). It is kept working against
 * the existing POST /auth/register contract in case it is routed again.
 */
const SignUp = () => {
    const { register, isSignedIn } = useAuth();
    const navigate = useNavigate();

    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [fieldErrors, setFieldErrors] = useState({});

    useEffect(() => {
        if (isSignedIn) navigate('/');
    }, [isSignedIn, navigate]);

    const validate = () => {
        const errors = {};
        if (!firstName.trim()) errors.firstName = 'Enter your first name.';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = 'Enter a valid email address.';
        if (password.length < 6) errors.password = 'Use at least 6 characters.';
        if (confirmPassword !== password) errors.confirmPassword = 'Passwords do not match.';
        setFieldErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (loading) return;
        setError('');
        if (!validate()) return;
        setLoading(true);
        try {
            await register({
                firstName: firstName.trim(),
                lastName: lastName.trim(),
                email: email.trim(),
                password,
            });
            toast.success('Account created. Welcome to DineXis.');
            navigate('/');
        } catch (err) {
            // Typed values stay in the form so the customer can fix and retry.
            setError(err.response?.data?.message || 'We could not create your account. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const field = (id, label, input, errorKey) => (
        <div>
            <label htmlFor={id} className="dx-label">{label}</label>
            {input}
            {fieldErrors[errorKey] && (
                <p id={`${id}-error`} role="alert" className="dx-field-error">{fieldErrors[errorKey]}</p>
            )}
        </div>
    );

    const describedBy = (id, key) => (fieldErrors[key] ? `${id}-error` : undefined);

    return (
        <div className="min-h-dvh flex items-center justify-center px-4 py-8 sm:py-12 bg-charcoal">
            <div className="dx-card w-full max-w-md overflow-hidden">
                <div className="p-5 sm:p-8 border-b border-white/10 text-center">
                    <h1 className="text-3xl sm:text-4xl font-serif font-black text-white tracking-tight">
                        Sign <span className="text-gold">up</span>
                    </h1>
                    <p className="dx-help mt-2">Create a DineXis account to order food and book tables.</p>
                </div>

                <div className="p-5 sm:p-8">
                    {error && (
                        <div role="alert" className="dx-alert-error mb-6">
                            <AlertCircle size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
                            <p>{error}</p>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} noValidate className="space-y-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {field('signup-first-name', 'First name *', (
                                <input
                                    id="signup-first-name"
                                    type="text"
                                    required
                                    autoComplete="given-name"
                                    aria-invalid={Boolean(fieldErrors.firstName)}
                                    aria-describedby={describedBy('signup-first-name', 'firstName')}
                                    className="dx-input"
                                    value={firstName}
                                    onChange={(e) => setFirstName(e.target.value)}
                                />
                            ), 'firstName')}
                            {field('signup-last-name', 'Last name', (
                                <input
                                    id="signup-last-name"
                                    type="text"
                                    autoComplete="family-name"
                                    className="dx-input"
                                    value={lastName}
                                    onChange={(e) => setLastName(e.target.value)}
                                />
                            ), 'lastName')}
                        </div>

                        {field('signup-email', 'Email address *', (
                            <input
                                id="signup-email"
                                type="email"
                                required
                                autoComplete="email"
                                inputMode="email"
                                aria-invalid={Boolean(fieldErrors.email)}
                                aria-describedby={describedBy('signup-email', 'email')}
                                className="dx-input"
                                placeholder="you@example.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        ), 'email')}

                        <div>
                            <label htmlFor="signup-password" className="dx-label">Password *</label>
                            <div className="relative">
                                <input
                                    id="signup-password"
                                    type={showPassword ? 'text' : 'password'}
                                    required
                                    minLength={6}
                                    autoComplete="new-password"
                                    aria-invalid={Boolean(fieldErrors.password)}
                                    aria-describedby={fieldErrors.password ? 'signup-password-error' : 'signup-password-help'}
                                    className="dx-input pr-14"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((v) => !v)}
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    aria-pressed={showPassword}
                                    className="dx-touch absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-xl text-muted hover:text-gold"
                                >
                                    {showPassword
                                        ? <EyeOff size={20} aria-hidden="true" />
                                        : <Eye size={20} aria-hidden="true" />}
                                </button>
                            </div>
                            {fieldErrors.password
                                ? <p id="signup-password-error" role="alert" className="dx-field-error">{fieldErrors.password}</p>
                                : <p id="signup-password-help" className="text-sm text-muted mt-2">At least 6 characters.</p>}
                        </div>

                        {field('signup-confirm-password', 'Confirm password *', (
                            <input
                                id="signup-confirm-password"
                                type={showPassword ? 'text' : 'password'}
                                required
                                autoComplete="new-password"
                                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                                aria-describedby={describedBy('signup-confirm-password', 'confirmPassword')}
                                className="dx-input"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                            />
                        ), 'confirmPassword')}

                        <button type="submit" disabled={loading} className="dx-btn-primary w-full py-4 text-base">
                            {loading
                                ? <><Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> Creating your account…</>
                                : <>Create account <ArrowRight size={20} aria-hidden="true" /></>}
                        </button>
                    </form>

                    <div className="mt-8 text-center border-t border-white/5 pt-6 space-y-3">
                        <p className="text-muted text-sm">
                            Already have an account?{' '}
                            <Link to="/signin" className="text-gold font-bold underline underline-offset-4 min-h-[44px] inline-flex items-center">
                                Sign in
                            </Link>
                        </p>
                        <p className="text-muted text-sm">
                            Prefer no password? Sign in with a one-time code sent to your email.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default SignUp;
