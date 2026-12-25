import { useState, useEffect, createElement } from 'react';
import {
    Settings as SettingsIcon,
    User,
    CheckCircle,
    Bell,
    Volume2,
    Lock,
    Eye,
    EyeOff,
    KeyRound
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

const readStoredSettings = () => {
    try {
        const parsed = JSON.parse(localStorage.getItem('chefSettings') || 'null');
        return {
            sound: parsed?.sound ?? true,
            notifications: parsed?.notifications ?? true,
        };
    } catch {
        // Corrupt stored value must not crash the settings page.
        return { sound: true, notifications: true };
    }
};

const PasswordInput = ({ id, label, value, onChange, placeholder, show, onToggle, error, icon, autoComplete }) => (
    <div>
        <label htmlFor={id} className="dx-label">
            {label} <span aria-hidden="true" className="text-error">*</span>
        </label>
        <div className="relative">
            {createElement(icon, { className: 'absolute left-4 top-1/2 -translate-y-1/2 text-gold/70 w-4 h-4 pointer-events-none', 'aria-hidden': true })}
            <input
                id={id}
                name={id}
                type={show ? 'text' : 'password'}
                value={value}
                onChange={onChange}
                placeholder={placeholder}
                required
                autoComplete={autoComplete}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-error` : undefined}
                className="dx-input pl-11 pr-14 min-h-[52px]"
            />
            <button
                type="button"
                onClick={onToggle}
                aria-pressed={show}
                aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] flex items-center justify-center text-muted hover:text-gold transition-colors"
            >
                {show ? <EyeOff className="w-5 h-5" aria-hidden="true" /> : <Eye className="w-5 h-5" aria-hidden="true" />}
            </button>
        </div>
        {error && <p id={`${id}-error`} className="dx-field-error">{error}</p>}
    </div>
);

const SettingToggle = ({ icon, title, description, checked, onToggle }) => (
    <div className="flex items-center justify-between gap-3 p-4 sm:p-5 rounded-2xl bg-white/5 border border-white/5 min-w-0">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="w-10 h-10 bg-gold/10 rounded-xl flex items-center justify-center border border-gold/20 text-gold shrink-0">
                {createElement(icon, { className: 'w-4 h-4', 'aria-hidden': true })}
            </div>
            <div className="min-w-0">
                <p className="text-soft-white font-bold">{title}</p>
                <p className="text-muted text-sm">{description}</p>
                <p className="text-sm font-semibold mt-1">
                    <span className={`dx-badge ${checked ? 'dx-badge-success' : ''}`}>{checked ? 'On' : 'Off'}</span>
                </p>
            </div>
        </div>
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={title}
            onClick={onToggle}
            className="min-h-[48px] min-w-[64px] shrink-0 flex items-center justify-center rounded-full"
        >
            <span className={`relative block w-14 h-8 rounded-full transition-colors ${checked ? 'bg-success' : 'bg-white/20'}`} aria-hidden="true">
                <span className={`absolute top-1 w-6 h-6 rounded-full bg-white transition-all ${checked ? 'left-7' : 'left-1'}`} />
            </span>
        </button>
    </div>
);

const Settings = () => {
    const { user } = useAuth();
    const [savedSettings, setSavedSettings] = useState({ sound: true, notifications: true });
    const [settings, setSettings] = useState({ sound: true, notifications: true });
    const [saving, setSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState('');

    const [passwordForm, setPasswordForm] = useState({
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
    });
    const [passwordErrors, setPasswordErrors] = useState({});
    const [passwordMessage, setPasswordMessage] = useState('');
    const [changingPassword, setChangingPassword] = useState(false);
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    useEffect(() => {
        const stored = readStoredSettings();
        setSavedSettings(stored);
        setSettings(stored);
    }, []);

    const isDirty = settings.sound !== savedSettings.sound ||
        settings.notifications !== savedSettings.notifications;

    const toggleSetting = (key) => {
        setSaveMessage('');
        setSettings(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const handleSave = () => {
        if (saving || !isDirty) return;
        setSaving(true);
        try {
            localStorage.setItem('chefSettings', JSON.stringify(settings));
            setSavedSettings(settings);
            setSaveMessage('Settings saved.');
            toast.success('Settings saved.');
        } catch {
            setSaveMessage('');
            toast.error('Settings could not be saved on this device.');
        } finally {
            setSaving(false);
        }
    };

    const handleCancelSettings = () => {
        setSettings(savedSettings);
        setSaveMessage('');
    };

    const updatePasswordField = (field) => (e) => {
        setPasswordForm(prev => ({ ...prev, [field]: e.target.value }));
        setPasswordErrors(prev => ({ ...prev, [field]: undefined }));
        setPasswordMessage('');
    };

    const validatePassword = () => {
        const errors = {};
        if (!passwordForm.currentPassword) {
            errors.currentPassword = 'Enter your current password.';
        }
        if (!passwordForm.newPassword) {
            errors.newPassword = 'Enter a new password.';
        } else if (passwordForm.newPassword.length < 6) {
            errors.newPassword = 'New password must be at least 6 characters.';
        } else if (passwordForm.currentPassword &&
            passwordForm.currentPassword === passwordForm.newPassword) {
            errors.newPassword = 'New password must be different from your current password.';
        }
        if (!passwordForm.confirmPassword) {
            errors.confirmPassword = 'Enter the new password again.';
        } else if (passwordForm.newPassword !== passwordForm.confirmPassword) {
            errors.confirmPassword = 'Passwords do not match.';
        }
        setPasswordErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        if (changingPassword) return;
        if (!validatePassword()) return;

        setChangingPassword(true);
        try {
            const { data } = await api.post('/auth/change-password', {
                currentPassword: passwordForm.currentPassword,
                newPassword: passwordForm.newPassword
            });
            // Other sessions were signed out; keep this one with its new token.
            if (data?.token) localStorage.setItem('dinexis_token', data.token);
            setPasswordMessage('Password changed. Use the new password next time you log in.');
            toast.success('Password changed.');
            setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
            setPasswordErrors({});
            setShowCurrentPassword(false);
            setShowNewPassword(false);
            setShowConfirmPassword(false);
        } catch (err) {
            const message = err.response?.data?.message || 'Password could not be changed. Please retry.';
            if (message.toLowerCase().includes('incorrect') || message.toLowerCase().includes('current')) {
                setPasswordErrors({ currentPassword: 'Current password is incorrect.' });
            } else {
                setPasswordErrors({ form: message });
            }
            toast.error(message);
        } finally {
            setChangingPassword(false);
        }
    };

    const displayName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Chef account';

    return (
        <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8 min-w-0">
            <header>
                <div className="flex items-center gap-4 mb-2">
                    <div className="w-11 h-11 bg-gold/10 rounded-2xl flex items-center justify-center text-gold shrink-0">
                        <SettingsIcon className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-serif font-black tracking-tighter">
                        Chef <span className="text-gold">settings</span>
                    </h1>
                </div>
                <p className="text-muted text-sm">Alerts and password for this kitchen station.</p>
            </header>

            <section aria-labelledby="chef-station-info" className="dx-card space-y-5">
                <h2 id="chef-station-info" className="text-xl font-serif font-bold text-gold flex items-center gap-3">
                    <User className="w-5 h-5" aria-hidden="true" /> Your account
                </h2>
                <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5 rounded-2xl bg-white/5 border border-white/5">
                    <div className="w-12 h-12 bg-gold/10 rounded-xl flex items-center justify-center border border-gold/20 overflow-hidden shrink-0" aria-hidden="true">
                        {user?.avatar
                            ? <img src={user.avatar} alt="" className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                            : <User className="w-5 h-5 text-gold" />}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-soft-white font-bold break-words">{displayName}</p>
                        {user?.email && <p className="text-muted text-sm break-all">{user.email}</p>}
                        <p className="text-muted text-sm">Role: Chef</p>
                    </div>
                    <span className="dx-badge dx-badge-success">
                        <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" /> Active account
                    </span>
                </div>
            </section>

            <section aria-labelledby="chef-alert-preferences" className="dx-card space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 id="chef-alert-preferences" className="text-xl font-serif font-bold text-gold flex items-center gap-3">
                        <SettingsIcon className="w-5 h-5" aria-hidden="true" /> Alert preferences
                    </h2>
                    {isDirty && <span className="dx-badge dx-badge-warning">Unsaved changes</span>}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <SettingToggle
                        icon={Volume2}
                        title="Sound alerts"
                        description="Play a sound when a new order arrives."
                        checked={settings.sound}
                        onToggle={() => toggleSetting('sound')}
                    />
                    <SettingToggle
                        icon={Bell}
                        title="On-screen notifications"
                        description="Show a message on screen for new orders."
                        checked={settings.notifications}
                        onToggle={() => toggleSetting('notifications')}
                    />
                </div>

                {saveMessage && (
                    <p role="status" className="dx-alert-success text-sm">
                        <CheckCircle className="w-5 h-5 text-success shrink-0" aria-hidden="true" /> {saveMessage}
                    </p>
                )}

                <div className="flex flex-wrap gap-3">
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || !isDirty}
                        aria-busy={saving}
                        className="dx-btn dx-btn-primary flex-1 sm:flex-none min-h-[52px]"
                    >
                        {saving ? 'Saving…' : 'Save alert settings'}
                    </button>
                    <button
                        type="button"
                        onClick={handleCancelSettings}
                        disabled={saving || !isDirty}
                        className="dx-btn dx-btn-ghost flex-1 sm:flex-none min-h-[52px]"
                    >
                        Cancel changes
                    </button>
                </div>
            </section>

            <section aria-labelledby="chef-change-password" className="dx-card space-y-5">
                <h2 id="chef-change-password" className="text-xl font-serif font-bold text-gold flex items-center gap-3">
                    <Lock className="w-5 h-5" aria-hidden="true" /> Change password
                </h2>

                <form onSubmit={handleChangePassword} noValidate className="space-y-4 max-w-md">
                    <PasswordInput
                        id="chef-current-password"
                        label="Current password"
                        value={passwordForm.currentPassword}
                        onChange={updatePasswordField('currentPassword')}
                        placeholder="Enter current password"
                        show={showCurrentPassword}
                        onToggle={() => setShowCurrentPassword(p => !p)}
                        error={passwordErrors.currentPassword}
                        icon={KeyRound}
                        autoComplete="current-password"
                    />
                    <PasswordInput
                        id="chef-new-password"
                        label="New password"
                        value={passwordForm.newPassword}
                        onChange={updatePasswordField('newPassword')}
                        placeholder="At least 6 characters"
                        show={showNewPassword}
                        onToggle={() => setShowNewPassword(p => !p)}
                        error={passwordErrors.newPassword}
                        icon={Lock}
                        autoComplete="new-password"
                    />
                    <PasswordInput
                        id="chef-confirm-password"
                        label="Confirm new password"
                        value={passwordForm.confirmPassword}
                        onChange={updatePasswordField('confirmPassword')}
                        placeholder="Enter new password again"
                        show={showConfirmPassword}
                        onToggle={() => setShowConfirmPassword(p => !p)}
                        error={passwordErrors.confirmPassword}
                        icon={Lock}
                        autoComplete="new-password"
                    />

                    {passwordErrors.form && (
                        <p role="alert" className="dx-alert-error text-sm">{passwordErrors.form}</p>
                    )}
                    {passwordMessage && (
                        <p role="status" className="dx-alert-success text-sm">
                            <CheckCircle className="w-5 h-5 text-success shrink-0" aria-hidden="true" /> {passwordMessage}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={changingPassword}
                        aria-busy={changingPassword}
                        className="dx-btn dx-btn-primary w-full"
                    >
                        <Lock className="w-4 h-4" aria-hidden="true" />
                        {changingPassword ? 'Updating password…' : 'Update password'}
                    </button>
                </form>
            </section>
        </div>
    );
};

export default Settings;
