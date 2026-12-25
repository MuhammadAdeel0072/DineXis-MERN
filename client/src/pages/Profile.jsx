import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
    User, MapPin, Bell, Shield, LogOut, Camera, CheckCircle, ChevronRight,
    Loader2, Save, Trash2, Lock, X, Calendar, Clock, ShoppingBag, Plus,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import apiClient from '../services/apiClient';
import toast from 'react-hot-toast';
import OrderHistory from './OrderHistory';
import { getMyReservations } from '../services/reservationService';

const TABS = [
    { id: 'personal', label: 'Personal information', icon: User },
    { id: 'address', label: 'Addresses', icon: MapPin },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'security', label: 'Password and security', icon: Shield },
    { id: 'orders', label: 'My orders', icon: ShoppingBag },
    { id: 'bookings', label: 'Booking history', icon: Calendar },
];

const TabHeading = ({ icon, title, subtitle, action }) => {
    const Icon = icon;
    return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 shrink-0 bg-gold/10 rounded-2xl flex items-center justify-center border border-gold/20">
                <Icon className="w-5 h-5 text-gold" aria-hidden="true" />
            </div>
            <div>
                <h2 className="text-2xl sm:text-3xl font-serif font-black text-white dx-break">{title}</h2>
                <p className="text-muted text-sm mt-0.5">{subtitle}</p>
            </div>
        </div>
        {action}
    </div>
    );
};

const Profile = () => {
    const { user, loading: isLoading, logout, updateProfile, refreshProfile } = useAuth();
    const navigate = useNavigate();

    const [activeTab, setActiveTab] = useState('personal');
    const [isSaving, setIsSaving] = useState(false);
    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [reservations, setReservations] = useState([]);
    const [loadingReservations, setLoadingReservations] = useState(false);
    const [reservationsError, setReservationsError] = useState(false);
    const [personalError, setPersonalError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [addressError, setAddressError] = useState('');
    const [showAddressForm, setShowAddressForm] = useState(false);
    const [newAddress, setNewAddress] = useState({ street: '', city: '', state: '', zipCode: '' });
    const [isSavingAddress, setIsSavingAddress] = useState(false);
    const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
    const logoutCloseRef = useRef(null);

    const [personalInfo, setPersonalInfo] = useState({ firstName: '', lastName: '', phone: '' });
    const [passwordData, setPasswordData] = useState({
        currentPassword: '', newPassword: '', confirmPassword: '',
    });

    // Seed the form once the profile arrives (it loads asynchronously;
    // previously the fields stayed empty).
    useEffect(() => {
        if (user) {
            setPersonalInfo({
                firstName: user.firstName || '',
                lastName: user.lastName || '',
                phone: user.phone || user.phoneNumber || '',
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?._id]);

    const fetchReservations = useCallback(async () => {
        try {
            setLoadingReservations(true);
            setReservationsError(false);
            const data = await getMyReservations();
            setReservations(Array.isArray(data) ? data : []);
        } catch {
            setReservationsError(true);
        } finally {
            setLoadingReservations(false);
        }
    }, []);

    useEffect(() => {
        if (activeTab === 'bookings') fetchReservations();
    }, [activeTab, fetchReservations]);

    useEffect(() => {
        if (!showLogoutModal) return undefined;
        logoutCloseRef.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape') setShowLogoutModal(false); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [showLogoutModal]);

    const handleSaveProfile = async (e) => {
        e.preventDefault();
        if (isSaving) return;
        if (!personalInfo.firstName.trim() || !personalInfo.lastName.trim()) {
            setPersonalError('Enter your first and last name.');
            return;
        }
        setPersonalError('');
        setIsSaving(true);
        try {
            await updateProfile({
                firstName: personalInfo.firstName.trim(),
                lastName: personalInfo.lastName.trim(),
                phone: personalInfo.phone.trim(),
            });
            await refreshProfile();
            toast.success('Personal information updated');
        } catch (err) {
            setPersonalError(err.response?.data?.message || 'We could not update your information. Your typed details are still here — please try again.');
        } finally {
            setIsSaving(false);
        }
    };

    const handleAvatarChange = (e) => {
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

    const handlePasswordChange = async (e) => {
        e.preventDefault();
        if (isSaving) return;
        if (!passwordData.currentPassword) {
            setPasswordError('Enter your current password.');
            return;
        }
        if (passwordData.newPassword.length < 6) {
            setPasswordError('Your new password must be at least 6 characters.');
            return;
        }
        if (passwordData.newPassword !== passwordData.confirmPassword) {
            setPasswordError('The new passwords do not match.');
            return;
        }
        setPasswordError('');
        setIsSaving(true);
        try {
            const { data } = await apiClient.post('/auth/change-password', {
                currentPassword: passwordData.currentPassword,
                newPassword: passwordData.newPassword,
            });
            // Other sessions were signed out; keep this one with its new token.
            if (data?.token) localStorage.setItem('dinexis_token', data.token);
            toast.success('Password changed');
            setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
        } catch (err) {
            setPasswordError(err.response?.data?.message || 'We could not change your password. Please try again.');
        } finally {
            setIsSaving(false);
        }
    };

    // Addresses are stored on the user profile (street/city/state/zipCode)
    // and saved through the same update-profile endpoint.
    const saveAddresses = async (addresses, successMessage) => {
        setIsSavingAddress(true);
        setAddressError('');
        try {
            await updateProfile({ addresses });
            await refreshProfile();
            toast.success(successMessage);
            return true;
        } catch (err) {
            setAddressError(err.response?.data?.message || 'We could not save your addresses. Please try again.');
            return false;
        } finally {
            setIsSavingAddress(false);
        }
    };

    const handleAddAddress = async (e) => {
        e.preventDefault();
        if (isSavingAddress) return;
        if (!newAddress.street.trim() || !newAddress.city.trim()) {
            setAddressError('Enter the street address and city.');
            return;
        }
        const addresses = [...(user?.addresses || []), {
            street: newAddress.street.trim(),
            city: newAddress.city.trim(),
            state: newAddress.state.trim(),
            zipCode: newAddress.zipCode.trim(),
            isDefault: (user?.addresses || []).length === 0,
        }];
        if (await saveAddresses(addresses, 'Address saved')) {
            setNewAddress({ street: '', city: '', state: '', zipCode: '' });
            setShowAddressForm(false);
        }
    };

    const handleDeleteAddress = async (index) => {
        if (isSavingAddress) return;
        if (!window.confirm('Remove this saved address?')) return;
        const addresses = (user?.addresses || []).filter((_, i) => i !== index);
        await saveAddresses(addresses, 'Address removed');
    };

    if (isLoading) {
        return (
            <div role="status" aria-label="Loading your profile" className="container mx-auto px-4 py-16 max-w-7xl space-y-4">
                <div className="dx-skeleton h-12 w-56 sm:w-64 max-w-full" />
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="dx-skeleton h-96" />
                    <div className="dx-skeleton h-96 lg:col-span-2" />
                </div>
                <p className="dx-help">Loading your profile…</p>
            </div>
        );
    }

    const reservationBadge = (status) => {
        switch (status) {
            case 'Confirmed': return 'dx-badge dx-badge-success';
            case 'Cancelled': return 'dx-badge dx-badge-error';
            case 'Completed': return 'dx-badge dx-badge-info';
            default: return 'dx-badge dx-badge-warning';
        }
    };

    const addressText = (addr) => [
        addr.street || addr.address,
        addr.area,
        addr.city,
        addr.state,
        addr.zipCode,
    ].filter(Boolean).join(', ');

    return (
        <div className="container mx-auto px-4 sm:px-6 py-10 sm:py-12 max-w-7xl">
            <h1 className="sr-only">My profile</h1>
            <div className="flex flex-col lg:flex-row gap-6 lg:gap-10">
                <div className="w-full lg:w-80 shrink-0">
                    <div className="dx-card p-5 sm:p-8 lg:sticky lg:top-24">
                        <div className="flex flex-col items-center text-center mb-8">
                            <div className="relative mb-5">
                                <div className="w-24 h-24 rounded-full border-2 border-gold/30 bg-charcoal overflow-hidden flex items-center justify-center">
                                    {user?.avatar
                                        ? <img src={user.avatar} alt="Your profile picture" className="w-full h-full object-cover" />
                                        : <User className="w-12 h-12 text-gold/40" aria-hidden="true" />}
                                </div>
                                <label
                                    htmlFor="profile-avatar-file"
                                    aria-label={isUploadingPhoto ? 'Uploading profile picture' : 'Change profile picture'}
                                    className="dx-touch absolute -bottom-1 -right-1 bg-gold rounded-full flex items-center justify-center cursor-pointer border-2 border-charcoal"
                                >
                                    {isUploadingPhoto
                                        ? <Loader2 className="w-5 h-5 text-charcoal animate-spin" aria-hidden="true" />
                                        : <Camera className="w-5 h-5 text-charcoal" aria-hidden="true" />}
                                </label>
                                <input
                                    id="profile-avatar-file"
                                    type="file"
                                    className="sr-only"
                                    accept="image/*"
                                    onChange={handleAvatarChange}
                                />
                            </div>
                            <p className="text-2xl font-serif font-black text-white mb-1 break-words">
                                {user?.firstName} {user?.lastName}
                            </p>
                            <p className="text-sm text-muted break-all">{user?.email}</p>
                        </div>

                        <nav aria-label="Profile sections">
                            <ul className="space-y-1">
                                {TABS.map((tab) => {
                                    const Icon = tab.icon;
                                    const isActive = activeTab === tab.id;
                                    return (
                                        <li key={tab.id}>
                                            <button
                                                type="button"
                                                onClick={() => setActiveTab(tab.id)}
                                                aria-current={isActive ? 'page' : undefined}
                                                className={`w-full min-h-[44px] flex items-center justify-between gap-3 px-4 py-3 rounded-2xl text-left transition-all ${
                                                    isActive
                                                        ? 'bg-gold text-charcoal font-bold'
                                                        : 'text-muted hover:bg-white/5 hover:text-white'
                                                }`}
                                            >
                                                <span className="flex items-center gap-3 min-w-0">
                                                    <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-charcoal' : 'text-gold'}`} aria-hidden="true" />
                                                    <span className="text-sm font-bold">{tab.label}</span>
                                                </span>
                                                <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                            <div className="pt-4 mt-4 border-t border-white/5">
                                <button
                                    type="button"
                                    onClick={() => setShowLogoutModal(true)}
                                    className="w-full min-h-[44px] flex items-center gap-3 px-4 py-3 rounded-2xl text-error hover:bg-error/10 font-bold text-sm"
                                >
                                    <LogOut className="w-5 h-5" aria-hidden="true" />
                                    Sign out
                                </button>
                            </div>
                        </nav>
                    </div>
                </div>

                <div className="flex-1 min-w-0">
                    <div className="dx-card p-5 sm:p-8 md:p-10">
                        {activeTab === 'personal' && (
                            <div>
                                <TabHeading icon={User} title="Personal information" subtitle="Your name, email, and phone number" />
                                <form onSubmit={handleSaveProfile} noValidate>
                                    {personalError && <div role="alert" className="dx-alert-error mb-5"><p>{personalError}</p></div>}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                        <div>
                                            <label htmlFor="profile-first-name" className="dx-label">First name *</label>
                                            <input
                                                id="profile-first-name"
                                                required
                                                autoComplete="given-name"
                                                value={personalInfo.firstName}
                                                onChange={(e) => setPersonalInfo({ ...personalInfo, firstName: e.target.value })}
                                                className="dx-input"
                                            />
                                        </div>
                                        <div>
                                            <label htmlFor="profile-last-name" className="dx-label">Last name *</label>
                                            <input
                                                id="profile-last-name"
                                                required
                                                autoComplete="family-name"
                                                value={personalInfo.lastName}
                                                onChange={(e) => setPersonalInfo({ ...personalInfo, lastName: e.target.value })}
                                                className="dx-input"
                                            />
                                        </div>
                                        <div>
                                            <span className="dx-label" id="profile-email-label">Email address</span>
                                            <p aria-labelledby="profile-email-label" className="dx-input flex items-center justify-between gap-3 text-muted break-all">
                                                {user?.email || 'Not available'}
                                                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                                            </p>
                                            <p className="text-sm text-muted mt-2">Your email is used to sign in and cannot be changed here.</p>
                                        </div>
                                        <div>
                                            <label htmlFor="profile-phone" className="dx-label">Phone number</label>
                                            <input
                                                id="profile-phone"
                                                type="tel"
                                                autoComplete="tel"
                                                inputMode="tel"
                                                value={personalInfo.phone}
                                                onChange={(e) => setPersonalInfo({ ...personalInfo, phone: e.target.value })}
                                                className="dx-input"
                                                placeholder="03xx-xxxxxxx"
                                            />
                                        </div>
                                    </div>
                                    <button type="submit" disabled={isSaving} className="dx-btn-primary mt-8 px-8 py-4 min-h-[52px] w-full sm:w-auto uppercase tracking-widest">
                                        {isSaving
                                            ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                            : <Save className="w-4 h-4" aria-hidden="true" />}
                                        {isSaving ? 'Saving…' : 'Save changes'}
                                    </button>
                                </form>
                            </div>
                        )}

                        {activeTab === 'address' && (
                            <div>
                                <TabHeading
                                    icon={MapPin}
                                    title="Addresses"
                                    subtitle="Saved delivery locations"
                                    action={(
                                        <button
                                            type="button"
                                            onClick={() => { setAddressError(''); setShowAddressForm((v) => !v); }}
                                            aria-expanded={showAddressForm}
                                            className="dx-btn-primary w-full sm:w-auto"
                                        >
                                            <Plus className="w-4 h-4" aria-hidden="true" /> Add address
                                        </button>
                                    )}
                                />
                                {addressError && <div role="alert" className="dx-alert-error mb-5"><p>{addressError}</p></div>}

                                {showAddressForm && (
                                    <form onSubmit={handleAddAddress} noValidate className="mb-6 p-4 sm:p-5 bg-white/[0.02] border border-white/10 rounded-3xl space-y-4">
                                        <h3 className="text-lg font-serif font-bold text-white">New address</h3>
                                        <div>
                                            <label htmlFor="profile-address-street" className="dx-label">Street address *</label>
                                            <input
                                                id="profile-address-street"
                                                required
                                                autoComplete="street-address"
                                                value={newAddress.street}
                                                onChange={(e) => setNewAddress({ ...newAddress, street: e.target.value })}
                                                className="dx-input"
                                                placeholder="House, street, area"
                                            />
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                            <div>
                                                <label htmlFor="profile-address-city" className="dx-label">City *</label>
                                                <input
                                                    id="profile-address-city"
                                                    required
                                                    autoComplete="address-level2"
                                                    value={newAddress.city}
                                                    onChange={(e) => setNewAddress({ ...newAddress, city: e.target.value })}
                                                    className="dx-input"
                                                />
                                            </div>
                                            <div>
                                                <label htmlFor="profile-address-state" className="dx-label">Province</label>
                                                <input
                                                    id="profile-address-state"
                                                    autoComplete="address-level1"
                                                    value={newAddress.state}
                                                    onChange={(e) => setNewAddress({ ...newAddress, state: e.target.value })}
                                                    className="dx-input"
                                                />
                                            </div>
                                            <div>
                                                <label htmlFor="profile-address-zip" className="dx-label">Postal code</label>
                                                <input
                                                    id="profile-address-zip"
                                                    autoComplete="postal-code"
                                                    inputMode="numeric"
                                                    value={newAddress.zipCode}
                                                    onChange={(e) => setNewAddress({ ...newAddress, zipCode: e.target.value })}
                                                    className="dx-input"
                                                />
                                            </div>
                                        </div>
                                        <div className="flex flex-col sm:flex-row gap-3">
                                            <button type="submit" disabled={isSavingAddress} className="dx-btn-primary flex-1">
                                                {isSavingAddress ? 'Saving…' : 'Save address'}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isSavingAddress}
                                                onClick={() => setShowAddressForm(false)}
                                                className="dx-btn-ghost flex-1"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </form>
                                )}

                                {(user?.addresses || []).length > 0 ? (
                                    <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {user.addresses.map((addr, idx) => (
                                            <li key={addr._id || idx} className="bg-white/[0.02] border border-white/10 p-5 rounded-3xl min-w-0">
                                                <div className="flex items-start justify-between gap-3 mb-3">
                                                    <div className="w-11 h-11 bg-white/5 rounded-2xl flex items-center justify-center border border-white/10 shrink-0">
                                                        <MapPin className="w-5 h-5 text-gold" aria-hidden="true" />
                                                    </div>
                                                    {addr.isDefault && <span className="dx-badge dx-badge-success">Default</span>}
                                                </div>
                                                <p className="text-muted text-sm leading-relaxed mb-4 dx-break">{addressText(addr) || 'Address not recorded'}</p>
                                                <button
                                                    type="button"
                                                    disabled={isSavingAddress}
                                                    onClick={() => handleDeleteAddress(idx)}
                                                    aria-label={`Remove address ${addressText(addr)}`}
                                                    className="dx-btn-danger w-full sm:w-auto"
                                                >
                                                    <Trash2 className="w-4 h-4" aria-hidden="true" /> Remove
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <div className="dx-empty">
                                        <MapPin className="w-12 h-12 text-gold mx-auto mb-4" aria-hidden="true" />
                                        <h3 className="text-lg font-serif font-bold text-white mb-2">No saved addresses</h3>
                                        <p className="mb-5">Save a delivery address here to check out faster next time.</p>
                                        <button type="button" onClick={() => setShowAddressForm(true)} className="dx-btn-primary w-full sm:w-auto">
                                            Add an address
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {activeTab === 'notifications' && (
                            <div>
                                <TabHeading icon={Bell} title="Notifications" subtitle="How we keep you updated" />
                                <div className="space-y-4">
                                    <div className="p-5 bg-white/[0.02] border border-white/5 rounded-3xl">
                                        <h3 className="text-white font-bold mb-1">Order updates</h3>
                                        <p className="dx-help mb-4">
                                            Order status changes appear live on the tracking page and in your
                                            orders list. There are no notification switches to set — updates are
                                            always shown there.
                                        </p>
                                        <Link to="/orders" className="dx-btn-ghost w-full sm:w-auto">View my orders</Link>
                                    </div>
                                    <div className="p-5 bg-white/[0.02] border border-white/5 rounded-3xl">
                                        <h3 className="text-white font-bold mb-1">Meal plan reminders</h3>
                                        <p className="dx-help mb-4">
                                            Your upcoming meal-plan deliveries and plan status are shown on the
                                            meal plans page.
                                        </p>
                                        <Link to="/plans" className="dx-btn-ghost w-full sm:w-auto">View meal plans</Link>
                                    </div>
                                    <div className="p-5 bg-white/[0.02] border border-white/5 rounded-3xl">
                                        <h3 className="text-white font-bold mb-1">Account and security</h3>
                                        <p className="dx-help mb-4">
                                            Sign-in codes are emailed to you when you sign in. Password and
                                            account controls are in Settings.
                                        </p>
                                        <Link to="/settings" className="dx-btn-ghost w-full sm:w-auto">Open settings</Link>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'security' && (
                            <div>
                                <TabHeading icon={Shield} title="Password and security" subtitle="Keep your account safe" />
                                <form onSubmit={handlePasswordChange} noValidate className="space-y-5 bg-white/[0.02] p-4 sm:p-6 rounded-3xl border border-white/5 mb-6">
                                    <h3 className="text-lg font-serif font-bold text-white">Change password</h3>
                                    {passwordError && <div role="alert" className="dx-alert-error"><p>{passwordError}</p></div>}
                                    <div>
                                        <label htmlFor="profile-current-password" className="dx-label">Current password *</label>
                                        <input
                                            id="profile-current-password"
                                            type="password"
                                            required
                                            autoComplete="current-password"
                                            value={passwordData.currentPassword}
                                            onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
                                            className="dx-input"
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                        <div>
                                            <label htmlFor="profile-new-password" className="dx-label">New password *</label>
                                            <input
                                                id="profile-new-password"
                                                type="password"
                                                required
                                                minLength={6}
                                                autoComplete="new-password"
                                                aria-describedby="profile-new-password-help"
                                                value={passwordData.newPassword}
                                                onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                                                className="dx-input"
                                            />
                                            <p id="profile-new-password-help" className="text-sm text-muted mt-2">At least 6 characters.</p>
                                        </div>
                                        <div>
                                            <label htmlFor="profile-confirm-password" className="dx-label">Confirm new password *</label>
                                            <input
                                                id="profile-confirm-password"
                                                type="password"
                                                required
                                                autoComplete="new-password"
                                                value={passwordData.confirmPassword}
                                                onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                                                className="dx-input"
                                            />
                                        </div>
                                    </div>
                                    <button type="submit" disabled={isSaving} className="dx-btn-primary px-8 py-4 min-h-[52px] w-full sm:w-auto uppercase tracking-widest">
                                        {isSaving
                                            ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                            : <CheckCircle className="w-4 h-4" aria-hidden="true" />}
                                        {isSaving ? 'Saving…' : 'Update password'}
                                    </button>
                                </form>

                                <div className="bg-error/5 border border-error/20 p-5 sm:p-6 rounded-3xl flex flex-col md:flex-row min-w-0 items-start md:items-center justify-between gap-5">
                                    <div>
                                        <h3 className="text-white font-bold mb-1">Delete account</h3>
                                        <p className="text-sm text-muted">
                                            Permanently delete your account and data. This is done in Settings,
                                            where you confirm by typing DELETE.
                                        </p>
                                    </div>
                                    <Link to="/settings" className="dx-btn-danger shrink-0 w-full md:w-auto">
                                        Delete account in Settings
                                    </Link>
                                </div>
                            </div>
                        )}

                        {activeTab === 'orders' && (
                            <div>
                                <TabHeading icon={ShoppingBag} title="Order history" subtitle="Your completed orders" />
                                <OrderHistory hideHeader />
                            </div>
                        )}

                        {activeTab === 'bookings' && (
                            <div>
                                <TabHeading
                                    icon={Calendar}
                                    title="Booking history"
                                    subtitle="Your table reservations"
                                    action={(
                                        <button type="button" onClick={() => navigate('/reservation')} className="dx-btn-primary w-full sm:w-auto">
                                            Book a table
                                        </button>
                                    )}
                                />
                                {loadingReservations ? (
                                    <div role="status" aria-label="Loading bookings" className="space-y-4">
                                        {[0, 1, 2].map((i) => <div key={i} className="dx-skeleton h-24" />)}
                                        <p className="dx-help">Loading your bookings…</p>
                                    </div>
                                ) : reservationsError ? (
                                    <div role="alert" className="dx-alert-error">
                                        <p className="flex-1">We could not load your bookings. Please try again.</p>
                                        <button type="button" onClick={fetchReservations} className="dx-btn-ghost shrink-0">Retry</button>
                                    </div>
                                ) : reservations.length > 0 ? (
                                    <ul className="space-y-4">
                                        {reservations.map((res) => (
                                            <li key={res._id} className="bg-white/[0.02] border border-white/10 p-4 sm:p-5 rounded-3xl min-w-0 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                                                <div className="flex items-center gap-4 min-w-0">
                                                    <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 bg-white/5 rounded-2xl flex flex-col items-center justify-center border border-white/10">
                                                        <span className="text-gold font-black text-xl leading-none">
                                                            {new Date(res.reservationDate).getDate()}
                                                        </span>
                                                        <span className="text-muted text-[10px] uppercase font-black tracking-widest mt-1">
                                                            {new Date(res.reservationDate).toLocaleString('default', { month: 'short' })}
                                                        </span>
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-white font-bold mb-1.5 flex flex-wrap items-center gap-2">
                                                            {res.occasion || 'Table reservation'}
                                                            <span className={reservationBadge(res.status)}>Status: {res.status}</span>
                                                        </p>
                                                        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                                                            <span className="flex items-center gap-1.5">
                                                                <Clock className="w-4 h-4" aria-hidden="true" /> {res.reservationTime}
                                                            </span>
                                                            <span className="flex items-center gap-1.5">
                                                                <User className="w-4 h-4" aria-hidden="true" />
                                                                {res.numberOfGuests} guest{res.numberOfGuests === 1 ? '' : 's'}
                                                            </span>
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-between sm:justify-start">
                                                    <span className={res.paymentStatus === 'Paid' ? 'dx-badge dx-badge-success' : 'dx-badge dx-badge-warning'}>
                                                        {res.paymentStatus === 'Paid' ? 'Paid' : 'Payment pending'}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => navigate('/reservation')}
                                                        aria-label="Manage this booking on the reservation page"
                                                        className="dx-touch flex items-center justify-center rounded-xl border border-white/10 text-gold hover:border-gold/40"
                                                    >
                                                        <ChevronRight className="w-5 h-5" aria-hidden="true" />
                                                    </button>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <div className="dx-empty">
                                        <Calendar className="w-12 h-12 text-gold mx-auto mb-4" aria-hidden="true" />
                                        <h3 className="text-lg font-serif font-bold text-white mb-2">No bookings yet</h3>
                                        <p className="mb-5">When you book a table, it will appear here.</p>
                                        <button type="button" onClick={() => navigate('/reservation')} className="dx-btn-primary w-full sm:w-auto">
                                            Book a table
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {showLogoutModal && (
                <div className="dx-modal-backdrop z-[100] bg-black/90" onClick={() => setShowLogoutModal(false)}>
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="profile-logout-title"
                        className="dx-card dx-modal-panel p-6 sm:p-10 max-w-md w-full text-center relative"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            ref={logoutCloseRef}
                            type="button"
                            onClick={() => setShowLogoutModal(false)}
                            aria-label="Close sign out confirmation"
                            className="dx-touch absolute top-4 right-4 flex items-center justify-center rounded-2xl border border-white/10 text-muted hover:text-white"
                        >
                            <X className="w-5 h-5" aria-hidden="true" />
                        </button>
                        <div className="w-16 h-16 bg-error/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-error/20">
                            <LogOut className="w-8 h-8 text-error" aria-hidden="true" />
                        </div>
                        <h2 id="profile-logout-title" className="text-3xl font-serif font-black text-white mb-3">Sign out?</h2>
                        <p className="dx-help mb-8">You will need to sign in again to order food or manage your account.</p>
                        <div className="flex flex-col sm:flex-row gap-3">
                            <button type="button" onClick={() => setShowLogoutModal(false)} className="dx-btn-ghost flex-1 py-4">
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => { logout(); navigate('/'); }}
                                className="dx-btn-danger flex-1 py-4"
                            >
                                Sign out
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Profile;
