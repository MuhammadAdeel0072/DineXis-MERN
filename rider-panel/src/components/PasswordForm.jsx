import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { Field } from './ui';

const EMPTY = { current: '', next: '', again: '' };

const PasswordForm = () => {
  const { t } = useTranslation();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const field = (key, label, autoComplete, hint) => <Field label={label} type="password" dir="ltr" autoComplete={autoComplete} hint={hint} error={errors[key]} value={form[key]} onChange={(e) => { setForm({ ...form, [key]: e.target.value }); setErrors({}); }} />;

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const wrong = {};
    if (!form.current) wrong.current = t('Enter your current password.');
    if (form.next.length < 12) wrong.next = t('Your new password must be at least 12 characters.');
    else if (form.next === form.current) wrong.next = t('Your new password must be different from the current one.');
    if (form.next !== form.again) wrong.again = t('The new passwords do not match.');
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    setBusy(true);
    try {
      const { data } = await api.post('/auth/change-password', { currentPassword: form.current, newPassword: form.next });
      // Other devices were signed out; keep this one with its new token.
      if (data?.token) localStorage.setItem('dinexis_token', data.token);
      toast.success(t('Password changed'));
      setForm(EMPTY);
    } catch (err) {
      const message = err.response?.data?.message || t('Your password could not be changed. Please try again.');
      setErrors(/incorrect|current/i.test(message) ? { current: message } : { form: message });
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {field('current', t('Current password'), 'current-password')}
      {field('next', t('New password'), 'new-password', t('At least 12 characters'))}
      {field('again', t('New password again'), 'new-password')}
      {errors.form && <p role="alert" className="dx-field-error">{errors.form}</p>}
      <button type="submit" disabled={busy} aria-busy={busy} className="dx-btn-ghost dx-big">{busy ? t('Saving…') : t('Change password')}</button>
    </form>
  );
};

export default PasswordForm;
