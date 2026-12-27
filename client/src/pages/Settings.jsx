import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';
import { User, Camera, X, AlertTriangle, Shield, Zap, Wallet, Loader2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import apiClient from '../services/apiClient';
import toast from 'react-hot-toast';

const Section = ({ title, icon, children }) => {
    const Icon = icon;
    return (
    <section aria-label={title} className="dx-card p-5 sm:p-10 mb-6 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-1 h-full bg-gold/40" aria-hidden="true" />
        <div className="flex items-center gap-4 mb-6 sm:mb-8 min-w-0">
            <div className="w-11 h-11 shrink-0 bg-gold/10 rounded-xl flex items-center justify-center border border-gold/20">
                <Icon className="w-5 h-5 text-gold" aria-hidden="true" />
            </div>
            <h2 className="text-2xl font-serif font-black text-white tracking-tight">{title}</h2>
        </div>
        {children}
    </section>
    );
};

const ConfirmModal = ({ open, title, onClose, children, labelledBy }) => {
    const closeRef = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        closeRef.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;
    return (
        <div className="dx-modal-backdrop z-[999] bg-black/90" onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={labelledBy}
                className="dx-card dx-modal-panel p-6 sm:p-10 max-w-md w-full text-center relative overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    ref={closeRef}
                    type="button"
                    onClick={onClose}
                    aria-label={`Close ${title}`}
                    className="dx-touch absolute top-4 right-4 flex items-center justify-center rounded-2xl border border-white/10 text-muted hover:text-white"
                >
                    <X className="w-5 h-5" aria-hidden="true" />
                </button>
                {children}
            </div>
        </div>
    );
};

const Settings = () => {
    const { user, loading: isLoading, logout, updateProfile, refreshProfile } = useAuth();
    const navigate = useNavigate();

    const [typedFirstName, setFirstName] = useState(null); // null: not typed yet
    const firstName = typedFirstName ?? user?.firstName ?? '';
    const [typedLastName, setLastName] = useState(null); // null: not typed yet
    const lastName = typedLastName ?? user?.lastName ?? '';
    const [nameError, setNameError] = useState('');
    const [isSavingName, setIsSavingName] = useState(false);
    const [showSignOutModal, setShowSignOutModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [isChangingPassword, setIsChangingPassword] = useState(false);

    const [topUpAmount, setTopUpAmount] = useState('');
    const [topUpError, setTopUpError] = useState('');
    const [isToppingUp, setIsToppingUp] = useState(false);

    const fileInputRef = useRef(null);

    if (isLoading) {
        return (
            <div role="status" aria-label="Loading settings" className="container mx-auto px-4 py-16 max-w-4xl space-y-4">
                <div className="dx-skeleton h-12 w-56" />
                <div className="dx-skeleton h-48" />
                <div className="dx-skeleton h-64" />
                <p className="dx-help">Loading your settings…</p>
            </div>
        );
    }

    const handleSaveName = async (e) => {
        e.preventDefault();
        if (isSavingName) return;
        if (!firstName.trim()) {
            setNameError('Enter your first name.');
            return;
        }
        setNameError('');
        setIsSavingName(true);
        try {
            await updateProfile({ firstName: firstName.trim(), lastName: lastName.trim() });
            // updateProfile's response omits walletBalance; reload the full
            // profile so the wallet card does not fall back to Rs. 0.
            await refreshProfile();
            toast.success('Profile updated');
        } catch (err) {
            setNameError(err.response?.data?.message || 'We could not update your profile. Your typed name is still here — please try again.');
        } finally {
            setIsSavingName(false);
        }
    };

    const handleSignOut = () => {
        logout();
        navigate('/');
    };

    const handleDeleteAccount = async () => {
        if (isDeleting) return;
        if (deleteConfirmText !== 'DELETE') {
            setDeleteError('Type DELETE exactly to confirm.');
            return;
        }
        setDeleteError('');
        setIsDeleting(true);
        try {
            await apiClient.delete('/auth/delete');
            toast.success('Your account has been deleted.');
            logout();
            navigate('/');
        } catch (err) {
            setDeleteError(err.response?.data?.message || 'We could not delete your account. Please try again.');
        } finally {
            setIsDeleting(false);
        }
    };

    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || isUploadingPhoto) return;
        if (!file.type.startsWith('image/')) {
            toast.error('Please choose an image file.');
            return;
        }
        const reader = new FileReader();
        reader.onloadend = async () => {
            setIsUploadingPhoto(true);
            try {
                await updateProfile({ avatar: reader.result });
                await refreshProfile();
                toast.success('Profile picture updated');
            } catch {
                toast.error('We could not update your photo. Please try a smaller image.');
            } finally {
                setIsUploadingPhoto(false);
            }
        };
        reader.readAsDataURL(file);
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        if (isChangingPassword) return;
        if (!currentPassword) {
            setPasswordError('Enter your current password.');
            return;
        }
        if (newPassword.length < 6) {
            setPasswordError('Your new password must be at least 6 characters.');
            return;
        }
        if (newPassword !== confirmNewPassword) {
            setPasswordError('The new passwords do not match.');
            return;
        }
        setPasswordError('');
        setIsChangingPassword(true);
        try {
            const { data } = await apiClient.post('/auth/change-password', { currentPassword, newPassword });
            // Other sessions were signed out; keep this one with its new token.
            if (data?.token) localStorage.setItem('dinexis_token', data.token);
            toast.success('Password updated');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmNewPassword('');
        } catch (err) {
            setPasswordError(err.response?.data?.message || 'We could not change your password. Please try again.');
        } finally {
            setIsChangingPassword(false);
        }
    };

    const handleTopUp = async (e) => {
        e.preventDefault();
        if (isToppingUp) return;
        const amount = Number(topUpAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
            setTopUpError('Enter an amount greater than 0.');
            return;
        }
        setTopUpError('');
        setIsToppingUp(true);
        try {
            await apiClient.post('/subscriptions/wallet/topup', { amount });
            toast.success(`Rs. ${amount.toLocaleString()} added to your wallet.`);
            setTopUpAmount('');
            await refreshProfile();
        } catch (err) {
            setTopUpError(err.response?.data?.message || 'Top-up failed. Please try again.');
        } finally {
            setIsToppingUp(false);
        }
    };

    return (
        <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-16 max-w-4xl">
            <div className="mb-10">
                <h1 className="text-4xl sm:text-5xl font-serif font-black text-white mb-2">Settings</h1>
                <p className="dx-help">Your wallet, meal plans, profile, and account security.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <section aria-labelledby="settings-wallet-heading" className="dx-card p-5 sm:p-8 bg-gold/5 border-gold/20 min-w-0">
                    <div className="flex items-center gap-3 mb-4">
                        <div className="p-3 bg-gold/10 rounded-2xl border border-gold/20">
                            <Wallet className="w-7 h-7 text-gold" aria-hidden="true" />
                        </div>
                        <h2 id="settings-wallet-heading" className="text-lg font-serif font-black text-white">Wallet</h2>
                    </div>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gold mb-1">Wallet balance</p>
                    <p className="text-3xl sm:text-4xl font-serif font-black text-white mb-2 dx-break">
                        Rs. {(user?.walletBalance || 0).toLocaleString()}
                    </p>
                    <p className="dx-help mb-5">Use your wallet balance for meal plans and orders.</p>
                    <form onSubmit={handleTopUp} noValidate className="flex gap-2">
                        <div className="flex-1 min-w-0">
                            <label htmlFor="settings-topup-amount" className="sr-only">Top-up amount in rupees</label>
                            <input
                                id="settings-topup-amount"
                                type="number"
                                min="1"
                                inputMode="numeric"
                                value={topUpAmount}
                                onChange={(e) => setTopUpAmount(e.target.value)}
                                aria-invalid={Boolean(topUpError)}
                                aria-describedby={topUpError ? 'settings-topup-error' : undefined}
                                placeholder="Amount (Rs.)"
                                className="dx-input"
                            />
                        </div>
                        <button type="submit" disabled={isToppingUp} className="dx-btn-primary shrink-0">
                            {isToppingUp ? 'Adding…' : 'Top up'}
                        </button>
                    </form>
                    {topUpError && <p id="settings-topup-error" role="alert" className="dx-field-error">{topUpError}</p>}
                </section>

                <section aria-labelledby="settings-plans-heading" className="dx-card p-5 sm:p-8 min-w-0">
                    <div className="p-3 bg-white/5 rounded-2xl border border-white/10 w-fit mb-4">
                        <Zap className="w-7 h-7 text-gold" aria-hidden="true" />
                    </div>
                    <h2 id="settings-plans-heading" className="text-2xl font-serif font-black text-white mb-2">Meal plans</h2>
                    <p className="dx-help mb-5">See, pause, resume, or edit your regular food deliveries.</p>
                    <Link to="/plans" className="dx-btn-ghost w-full sm:w-auto">Manage meal plans</Link>
                </section>
            </div>

            <Section title="Your profile" icon={User}>
                <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8 mb-8 p-5 sm:p-6 bg-white/[0.02] border border-white/5 rounded-3xl">
                    <div className="relative shrink-0">
                        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-4 border-gold/30 overflow-hidden bg-charcoal flex items-center justify-center">
                            {user?.avatar
                                ? <img src={user.avatar} alt="Your profile picture" className="w-full h-full object-cover" />
                                : <User className="w-14 h-14 text-gold/40" aria-hidden="true" />}
                        </div>
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isUploadingPhoto}
                            aria-label={isUploadingPhoto ? 'Uploading profile picture' : 'Change profile picture'}
                            className="dx-touch absolute -bottom-1 -right-1 flex items-center justify-center rounded-full bg-gold text-charcoal border-2 border-charcoal disabled:opacity-50"
                        >
                            {isUploadingPhoto
                                ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                                : <Camera className="w-5 h-5" aria-hidden="true" />}
                        </button>
                        <label htmlFor="settings-avatar-file" className="sr-only">Choose a profile picture</label>
                        <input
                            id="settings-avatar-file"
                            type="file"
                            ref={fileInputRef}
                            className="sr-only"
                            accept="image/*"
                            onChange={handleFileChange}
                        />
                    </div>
                    <div className="text-center sm:text-left min-w-0">
                        <p className="text-white font-serif font-black text-2xl sm:text-3xl mb-1 break-words">
                            {user?.firstName} {user?.lastName}
                        </p>
                        <p className="text-sm text-muted mb-4 break-all">{user?.email}</p>
                        <span className="dx-badge dx-badge-warning capitalize">{user?.role || 'Customer'} account</span>
                    </div>
                </div>

                <form onSubmit={handleSaveName} noValidate>
                    {nameError && <div role="alert" className="dx-alert-error mb-5"><p>{nameError}</p></div>}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
                        <div>
                            <label htmlFor="settings-first-name" className="dx-label">First name *</label>
                            <input
                                id="settings-first-name"
                                required
                                autoComplete="given-name"
                                value={firstName}
                                onChange={(e) => setFirstName(e.target.value)}
                                aria-invalid={Boolean(nameError)}
                                className="dx-input"
                            />
                        </div>
                        <div>
                            <label htmlFor="settings-last-name" className="dx-label">Last name</label>
                            <input
                                id="settings-last-name"
                                autoComplete="family-name"
                                value={lastName}
                                onChange={(e) => setLastName(e.target.value)}
                                className="dx-input"
                            />
                        </div>
                    </div>
                    <div className="mb-6">
                        <span className="dx-label" id="settings-email-label">Email address</span>
                        <p aria-labelledby="settings-email-label" className="dx-input flex flex-wrap items-center justify-between gap-3 text-muted break-all">
                            {user?.email || 'Not available'}
                            <span className="dx-badge shrink-0">Cannot be changed</span>
                        </p>
                    </div>
                    <button type="submit" disabled={isSavingName} className="dx-btn-primary w-full py-4 uppercase tracking-widest">
                        {isSavingName ? 'Saving…' : 'Save profile'}
                    </button>
                </form>
            </Section>

            <Section title="Login and security" icon={Shield}>
                <p className="dx-help mb-6">Change your password, sign out, or delete your account.</p>

                <form onSubmit={handleChangePassword} noValidate className="space-y-5 mb-8 p-4 sm:p-6 bg-white/[0.02] border border-white/5 rounded-3xl">
                    <h3 className="text-white font-serif font-black text-xl">Change password</h3>
                    {passwordError && <div role="alert" className="dx-alert-error"><p>{passwordError}</p></div>}
                    <div>
                        <label htmlFor="settings-current-password" className="dx-label">Current password *</label>
                        <input
                            id="settings-current-password"
                            type="password"
                            required
                            autoComplete="current-password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            className="dx-input"
                        />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                        <div>
                            <label htmlFor="settings-new-password" className="dx-label">New password *</label>
                            <input
                                id="settings-new-password"
                                type="password"
                                required
                                minLength={6}
                                autoComplete="new-password"
                                aria-describedby="settings-new-password-help"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className="dx-input"
                            />
                            <p id="settings-new-password-help" className="text-sm text-muted mt-2">At least 6 characters.</p>
                        </div>
                        <div>
                            <label htmlFor="settings-confirm-password" className="dx-label">Confirm new password *</label>
                            <input
                                id="settings-confirm-password"
                                type="password"
                                required
                                autoComplete="new-password"
                                value={confirmNewPassword}
                                onChange={(e) => setConfirmNewPassword(e.target.value)}
                                className="dx-input"
                            />
                        </div>
                    </div>
                    <button type="submit" disabled={isChangingPassword} className="dx-btn-ghost w-full py-4 uppercase tracking-widest">
                        {isChangingPassword ? 'Saving…' : 'Update password'}
                    </button>
                </form>

                <div className="flex flex-col gap-3">
                    <button type="button" onClick={() => setShowSignOutModal(true)} className="dx-btn-ghost w-full py-4 uppercase tracking-widest">
                        Sign out
                    </button>
                    <button
                        type="button"
                        onClick={() => { setDeleteError(''); setShowDeleteModal(true); }}
                        className="dx-btn-danger w-full py-4 uppercase tracking-widest"
                    >
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" /> Delete account
                    </button>
                </div>
            </Section>

            <ConfirmModal
                open={showSignOutModal}
                title="sign out confirmation"
                labelledBy="settings-signout-title"
                onClose={() => setShowSignOutModal(false)}
            >
                <div className="w-16 h-16 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-gold/20">
                    <Shield className="w-8 h-8 text-gold" aria-hidden="true" />
                </div>
                <h2 id="settings-signout-title" className="text-3xl font-serif font-black text-white mb-3">Sign out?</h2>
                <p className="dx-help mb-8">You will need to sign in again to order food or manage your account.</p>
                <div className="flex flex-col sm:flex-row gap-3">
                    <button type="button" onClick={() => setShowSignOutModal(false)} className="dx-btn-ghost flex-1 py-4">Cancel</button>
                    <button type="button" onClick={handleSignOut} className="dx-btn-primary flex-1 py-4">Sign out</button>
                </div>
            </ConfirmModal>

            <ConfirmModal
                open={showDeleteModal}
                title="delete account confirmation"
                labelledBy="settings-delete-title"
                onClose={() => { if (!isDeleting) { setShowDeleteModal(false); setDeleteConfirmText(''); } }}
            >
                <div className="w-16 h-16 bg-error/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-error/20">
                    <AlertTriangle className="w-8 h-8 text-error" aria-hidden="true" />
                </div>
                <h2 id="settings-delete-title" className="text-3xl font-serif font-black text-white mb-3">Delete account?</h2>
                <p className="dx-help mb-6">
                    This deletes your profile, addresses and notifications, with any points and wallet balance, and cannot be undone. The restaurant keeps its records of past orders and bookings, without your name. An open order, booking or meal plan has to be finished or cancelled first.
                    Your order history and meal plans will no longer be available.
                </p>
                {deleteError && <div role="alert" className="dx-alert-error mb-5 text-left"><p>{deleteError}</p></div>}
                <div className="mb-6 text-left">
                    <label htmlFor="settings-delete-confirm" className="dx-label">Type DELETE to confirm *</label>
                    <input
                        id="settings-delete-confirm"
                        type="text"
                        autoComplete="off"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        aria-invalid={Boolean(deleteError)}
                        className="dx-input text-center tracking-widest font-bold"
                        placeholder="DELETE"
                    />
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                    <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => { setShowDeleteModal(false); setDeleteConfirmText(''); }}
                        className="dx-btn-ghost flex-1 py-4"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleDeleteAccount}
                        disabled={deleteConfirmText !== 'DELETE' || isDeleting}
                        className="dx-btn-danger flex-1 py-4"
                    >
                        {isDeleting ? 'Deleting…' : 'Delete my account'}
                    </button>
                </div>
            </ConfirmModal>
        </div>
    );
};

export default Settings;
