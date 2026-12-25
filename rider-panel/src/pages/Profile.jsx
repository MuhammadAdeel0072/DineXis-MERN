import React, { useState, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';
import { User, Phone, Mail, Shield, LogOut, Camera, Lock, CheckCircle, Edit2, Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import toast from 'react-hot-toast';
import ConfirmDialog from '../components/ConfirmDialog';

const Profile = () => {
    const { t } = useTranslation();
    const { user, logout, updateProfile } = useAuth();
    const fileInputRef = useRef(null);

    const [isUpdatingAvatar, setIsUpdatingAvatar] = useState(false);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isChangingPassword, setIsChangingPassword] = useState(false);
    const [passwordError, setPasswordError] = useState('');

    const [confirmLogout, setConfirmLogout] = useState(false);
    const [phoneError, setPhoneError] = useState('');
    const [passwordSuccess, setPasswordSuccess] = useState('');
    const [isEditingPhone, setIsEditingPhone] = useState(false);
    const [phoneInput, setPhoneInput] = useState('');
    const [isUpdatingPhone, setIsUpdatingPhone] = useState(false);

    const handleEditPhone = () => {
        let currentPhone = user?.phone || '';
        if (currentPhone.startsWith('+92 ')) currentPhone = currentPhone.substring(4);
        else if (currentPhone.startsWith('+92')) currentPhone = currentPhone.substring(3);
        setPhoneInput(currentPhone.trim());
        setIsEditingPhone(true);
    };

    const handleSavePhone = async () => {
        if (isUpdatingPhone) return;
        const numericPhone = phoneInput.replace(/\D/g, '');
        if (numericPhone.length !== 10) {
            setPhoneError('Enter exactly 10 digits after +92 (for example 3001234567).');
            return;
        }
        setPhoneError('');

        setIsUpdatingPhone(true);
        const loadingToast = toast.loading('Updating phone number...');
        try {
            const formattedPhone = `+92 ${phoneInput.trim()}`;
            await updateProfile({ phone: formattedPhone });
            toast.dismiss(loadingToast);
            toast.success('Phone number updated.');
            setIsEditingPhone(false);
        } catch {
            toast.dismiss(loadingToast);
            setPhoneError('Phone number could not be updated. Please retry.');
            toast.error('Phone number could not be updated.');
        } finally {
            setIsUpdatingPhone(false);
        }
    };

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (file) {
            if (!file.type.startsWith('image/')) {
                toast.error('Choose an image file for your profile photo.');
                return;
            }
            if (file.size > 2 * 1024 * 1024) {
                toast.error('Photo is too large. Choose an image under 2 MB.');
                return;
            }
            const reader = new FileReader();
            reader.onloadend = async () => {
                const base64String = reader.result;
                setIsUpdatingAvatar(true);
                const loadingToast = toast.loading('Uploading photo...');
                try {
                    await updateProfile({ avatar: base64String });
                    toast.dismiss(loadingToast);
                    toast.success('Profile picture updated.');
                } catch {
                    toast.dismiss(loadingToast);
                    toast.error('Photo could not be updated. Please retry.');
                } finally {
                    setIsUpdatingAvatar(false);
                }
            };
            reader.readAsDataURL(file);
        }
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        if (isChangingPassword) return;
        if (!currentPassword) { setPasswordError('Enter your current password.'); return; }
        if (newPassword.length < 6) { setPasswordError('New password must be at least 6 characters.'); return; }
        if (newPassword === currentPassword) { setPasswordError('New password must be different from your current password.'); return; }
        if (newPassword !== confirmPassword) {
            setPasswordError('New passwords do not match.');
            return;
        }
        setPasswordError('');
        setPasswordSuccess('');

        setIsChangingPassword(true);
        const loadingToast = toast.loading('Changing password...');
        try {
            const { data } = await api.post('/auth/change-password', { currentPassword, newPassword });
            // Other sessions were signed out; keep this one with its new token.
            if (data?.token) localStorage.setItem('dinexis_token', data.token);
            toast.dismiss(loadingToast);
            toast.success('Password updated.');
            setPasswordSuccess('Password updated. Use the new password next time you log in.');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        } catch (err) {
            toast.dismiss(loadingToast);
            setPasswordError(err.response?.data?.message || 'Password could not be changed. Please retry.');
            toast.error(err.response?.data?.message || 'Password could not be changed.');
        } finally {
            setIsChangingPassword(false);
        }
    };

    return (
        <div className="max-w-3xl mx-auto space-y-6 sm:space-y-8 min-w-0">
            {/* Header Section */}
            <header className="flex flex-col items-center justify-center text-center py-6 sm:py-8 px-4 card-premium relative overflow-hidden bg-[radial-gradient(circle_at_center,rgba(212,175,55,0.03),transparent)]">
                <button type="button" aria-label="Change profile photo" className="relative mb-6 group cursor-pointer" onClick={() => fileInputRef.current?.click()} disabled={isUpdatingAvatar}>
                    <div className="w-28 h-28 rounded-2xl p-0.5 bg-gradient-to-tr from-gold to-crimson shadow-[0_0_30px_rgba(212,175,55,0.1)] flex items-center justify-center relative overflow-hidden">
                        {user?.avatar ? (
                            <img src={user.avatar} alt="" className="w-full h-full object-cover rounded-[0.9rem] border-2 border-charcoal" />
                        ) : (
                            <div className="flex flex-col items-center text-gold/20">
                                <User size={40} strokeWidth={1} />
                                <span className="text-[10px] font-black uppercase tracking-wide mt-1">Upload Photo</span>
                            </div>
                        )}
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-[0.9rem]">
                            <Camera className="text-white w-6 h-6" />
                        </div>
                    </div>
                    {isUpdatingAvatar && (
                        <div className="absolute inset-0 flex items-center justify-center bg-charcoal/60 rounded-2xl backdrop-blur-sm">
                            <div className="w-6 h-6 border-2 border-gold border-t-transparent rounded-full animate-spin"></div>
                        </div>
                    )}
                </button>
                <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} aria-label="Upload profile photo" />
                <p className="text-sm text-muted mb-4">Tap the photo to change it. Image under 2 MB.</p>

                <h1 className="text-3xl font-serif font-black tracking-tighter mb-1 break-words px-4">
                    {[user?.firstName, user?.lastName].filter(Boolean).join(' ') || t('profile', { defaultValue: 'Rider profile' })}
                </h1>
                <p className="text-sm text-muted">DineXis delivery rider</p>
                
                <div className="flex flex-wrap items-center justify-center gap-2 mt-6 px-4 py-2 bg-white/5 rounded-full border border-white/10 max-w-full text-center">
                    <CheckCircle className="w-3.5 h-3.5 text-green-500" />
                    <span className="text-xs font-bold uppercase tracking-wide text-muted">Verified rider account</span>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                {/* Account Details */}
                <section aria-label="Change password" className="card-premium p-5 sm:p-8 space-y-6 min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                        <div className="w-8 h-8 bg-gold/10 rounded-lg flex items-center justify-center border border-gold/20">
                            <Shield className="w-4 h-4 text-gold" />
                        </div>
                        <h2 className="text-lg font-serif font-black text-white">Change password</h2>
                    </div>
                    
                    <form onSubmit={handleChangePassword} noValidate className="space-y-4">
                        <div className="space-y-2">
                            <label htmlFor="current-password" className="dx-label">Current password <span aria-hidden="true" className="text-error">*</span></label>
                            <div className="relative">
                                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
                                <input 
                                    type="password" id="current-password" autoComplete="current-password" required
                                    value={currentPassword}
                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                    placeholder="Enter Current Password"
                                    className="w-full min-h-[52px] bg-white/[0.02] border border-white/10 focus:border-gold rounded-xl py-3 pl-10 pr-4 outline-none text-white transition-all font-bold"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label htmlFor="new-password" className="dx-label">New password <span aria-hidden="true" className="text-error">*</span></label>
                            <div className="relative">
                                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
                                <input 
                                    type="password" id="new-password" autoComplete="new-password" required
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    placeholder="At least 6 characters"
                                    className="w-full min-h-[52px] bg-white/[0.02] border border-white/10 focus:border-gold rounded-xl py-3 pl-10 pr-4 outline-none text-white transition-all font-bold"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label htmlFor="confirm-password" className="dx-label">Confirm new password <span aria-hidden="true" className="text-error">*</span></label>
                            <div className="relative">
                                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden="true" />
                                <input 
                                    type="password" id="confirm-password" autoComplete="new-password" required
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    placeholder="Confirm New Password"
                                    className="w-full min-h-[52px] bg-white/[0.02] border border-white/10 focus:border-gold rounded-xl py-3 pl-10 pr-4 outline-none text-white transition-all font-bold"
                                />
                            </div>
                        </div>

                        {passwordError && <p role="alert" className="dx-alert-error text-sm">{passwordError}</p>}
                        {passwordSuccess && (
                            <p role="status" className="dx-alert-success text-sm">
                                <CheckCircle className="w-5 h-5 text-success shrink-0" aria-hidden="true" /> {passwordSuccess}
                            </p>
                        )}
                        <button
                            type="submit"
                            aria-busy={isChangingPassword}
                            disabled={isChangingPassword}
                            className="w-full min-h-[52px] py-4 bg-white/5 border border-white/10 rounded-xl text-[11px] font-black uppercase tracking-[0.2em] hover:bg-gold hover:text-charcoal transition-all disabled:opacity-30"
                        >
                            {isChangingPassword ? 'Updating password…' : 'Update password'}
                        </button>
                    </form>
                </section>

                {/* Account Info & Logout */}
                <section className="space-y-4">
                    <div className="card-premium p-5 sm:p-8 space-y-5 min-w-0">
                        <h2 className="text-lg font-serif font-black text-white">{t('account_details', { defaultValue: 'Account details' })}</h2>
                        <div className="flex items-center gap-3 sm:gap-4 pb-5 border-b border-white/5 min-w-0">
                            <div className="w-10 h-10 shrink-0 bg-white/5 rounded-lg flex items-center justify-center border border-white/10">
                                <Mail className="w-5 h-5 text-gold/40" />
                            </div>
                            <div>
                                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-0.5">Email</p>
                                <p className="text-sm font-bold text-white break-all">{user?.email || "Email not provided"}</p>
                            </div>
                        </div>

                        <div className="flex items-center gap-3 sm:gap-4 pb-5 border-b border-white/5 min-w-0">
                            <div className="w-10 h-10 shrink-0 bg-white/5 rounded-lg flex items-center justify-center border border-white/10">
                                <Phone className="w-5 h-5 text-gold/40" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-0.5">Phone number</p>
                                {isEditingPhone ? (
                                    <div className="flex flex-wrap items-center gap-2 mt-1">
                                        <div className="flex-1 min-w-[150px] flex items-center bg-white/[0.05] border border-white/10 rounded focus-within:border-gold overflow-hidden transition-all">
                                            <span className="px-2.5 py-1.5 text-xs font-bold text-white/50 bg-white/5 border-r border-white/10">+92</span>
                                            <label htmlFor="rider-phone" className="sr-only">Phone number without country code</label>
                                            <input
                                                id="rider-phone"
                                                type="tel"
                                                autoComplete="tel-national"
                                                inputMode="numeric" 
                                                value={phoneInput} 
                                                onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))} 
                                                className="flex-1 min-h-[52px] min-w-0 bg-transparent px-2.5 py-1.5 font-bold text-white outline-none placeholder:text-muted"
                                                placeholder="3XX XXXXXXX"
                                            />
                                        </div>
                                        <button type="button" onClick={handleSavePhone} disabled={isUpdatingPhone} aria-label="Save phone number" className="min-h-[48px] min-w-[48px] flex items-center justify-center bg-success/20 text-success hover:bg-success hover:text-charcoal rounded transition-colors shrink-0 disabled:opacity-50">
                                            <Check className="w-5 h-5" aria-hidden="true" />
                                        </button>
                                        <button type="button" onClick={() => { setIsEditingPhone(false); setPhoneError(''); }} disabled={isUpdatingPhone} aria-label="Cancel phone edit" className="min-h-[48px] min-w-[48px] flex items-center justify-center bg-crimson/20 text-crimson hover:bg-crimson hover:text-white rounded transition-colors disabled:opacity-50">
                                            <X className="w-5 h-5" aria-hidden="true" />
                                        </button>
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-sm font-bold text-white break-all">{user?.phone || 'No phone number added'}</p>
                                        <button type="button" onClick={handleEditPhone} aria-label="Edit phone number" className="min-h-[48px] min-w-[48px] shrink-0 flex items-center justify-center text-muted hover:text-gold transition-colors">
                                            <Edit2 className="w-5 h-5" aria-hidden="true" />
                                        </button>
                                    </div>
                                )}
                                {phoneError && <p role="alert" className="dx-field-error">{phoneError}</p>}
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setConfirmLogout(true)}
                            className="dx-btn dx-btn-danger w-full min-h-[52px] mt-2"
                        >
                            <LogOut className="w-5 h-5" aria-hidden="true" />
                            {t('logout', { defaultValue: 'Log out' })}
                        </button>
                    </div>

                    <p className="text-sm text-muted text-center px-2">
                        Keep your password private. Log out when you finish your shift on a shared phone.
                    </p>
                </section>
            </div>

            <ConfirmDialog
                open={confirmLogout}
                title="Log out?"
                message="You will need your email and password to log in again."
                confirmLabel="Yes, log out"
                onConfirm={() => { setConfirmLogout(false); logout(); }}
                onCancel={() => setConfirmLogout(false)}
            />
        </div>
    );
};

export default Profile;
