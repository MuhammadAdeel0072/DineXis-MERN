import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Camera, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../components/ConfirmDialog';
import Language from '../components/Language';
import PasswordForm from '../components/PasswordForm';
import { Ltr } from '../components/parts';
import { Card, Field, Toggle } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { isDark, setDark } from '../utils/theme';

const readFile = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });

const PhoneCard = () => {
  const { t } = useTranslation();
  const { user, updateProfile } = useAuth();
  const [value, setValue] = useState(null); // null: not being changed
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (event) => {
    event.preventDefault();
    // 0300 1234567, 300 1234567 and +92 300 1234567 are the same number.
    const digits = value.replace(/\D/g, '').replace(/^(0092|92)?0?/, '');
    if (digits.length !== 10) return setError(t('Enter a mobile number like 0300 1234567.'));
    setBusy(true);
    try {
      await updateProfile({ phone: `+92 ${digits}` });
      toast.success(t('Phone number saved'));
      setValue(null);
    } catch (err) { setError(err.response?.data?.message || t('Your phone number could not be saved. Please try again.')); } finally { setBusy(false); }
  };
  if (value === null) {
    return (
      <Card title={t('Phone number')} action={<button type="button" onClick={() => { setValue(user?.phone || ''); setError(''); }} className="dx-btn-ghost dx-small">{t('Change')}</button>}>
        <p className="dx-break">{user?.phone ? <Ltr>{user.phone}</Ltr> : t('No phone number yet')}</p>
      </Card>
    );
  }
  return (
    <Card>
      <form onSubmit={save} noValidate className="space-y-4">
        <Field label={t('Phone number')} type="tel" dir="ltr" autoComplete="tel" maxLength={20} value={value} error={error} onChange={(e) => { setValue(e.target.value); setError(''); }} />
        <div className="grid grid-cols-2 gap-3"><button type="button" onClick={() => setValue(null)} disabled={busy} className="dx-btn-ghost">{t('Go back')}</button><button type="submit" disabled={busy} aria-busy={busy} className="dx-btn-primary">{busy ? t('Saving…') : t('Save')}</button></div>
      </form>
    </Card>
  );
};

const Profile = () => {
  const { t } = useTranslation();
  const { user, logout, updateProfile } = useAuth();
  const picker = useRef(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [dark, setDarkNow] = useState(isDark);

  const changePhoto = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error(t('Choose a picture.')); return; }
    if (file.size > 2 * 1024 * 1024) { toast.error(t('This picture is too large. Choose one under 2 MB.')); return; }
    setBusy(true);
    try {
      await updateProfile({ avatar: await readFile(file) });
      toast.success(t('Photo changed'));
    } catch { toast.error(t('Your photo could not be changed. Please try again.')); } finally { setBusy(false); }
  };

  return (
    <>
      <h1 className="dx-title">{t('Profile')}</h1>
      <section aria-label={t('Your account')} className="dx-card p-5 flex items-center gap-4">
        <button type="button" onClick={() => picker.current.click()} disabled={busy} aria-busy={busy} aria-label={t('Change your photo')} className={`relative w-20 h-20 shrink-0 rounded-full bg-peach text-rust inline-flex items-center justify-center ${busy ? 'animate-pulse' : ''}`}>
          {user?.avatar ? <img src={user.avatar} alt="" className="w-full h-full rounded-full object-cover" /> : <User className="w-9 h-9" aria-hidden="true" />}
          <span className="absolute -bottom-1 -end-1 w-8 h-8 rounded-full bg-ink text-page inline-flex items-center justify-center"><Camera className="w-4 h-4" aria-hidden="true" /></span>
        </button>
        <input ref={picker} type="file" accept="image/*" onChange={changePhoto} className="hidden" aria-label={t('Change your photo')} />
        <div className="min-w-0"><h2 className="dx-name dx-break">{[user?.firstName, user?.lastName].filter(Boolean).join(' ') || t('Your account')}</h2><p className="text-soft dx-break">{user?.role === 'admin' ? t('Owner') : t('Rider')}</p>{user?.email && <p className="text-sm text-soft dx-break"><Ltr>{user.email}</Ltr></p>}</div>
      </section>
      <PhoneCard />
      <Card title={t('This phone')}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2"><p className="dx-text">{t('Language')}</p><Language /></div>
        <Toggle label={t('Dark theme')} checked={dark} onChange={(on) => { setDark(on); setDarkNow(on); }} />
      </Card>
      <Card title={t('Change password')}><PasswordForm /></Card>
      <button type="button" onClick={() => setLeaving(true)} className="dx-btn-danger dx-big">{t('Sign out')}</button>
      <p className="text-sm text-soft text-center">{t('Sign out after your shift if others use this phone.')}</p>
      <ConfirmDialog open={leaving} title={t('Sign out?')} message={t('You need your email and password to sign in again.')} yes={t('Yes, sign out')} no={t('Go back')} onConfirm={() => { setLeaving(false); logout(); }} onCancel={() => setLeaving(false)} />
    </>
  );
};

export default Profile;
