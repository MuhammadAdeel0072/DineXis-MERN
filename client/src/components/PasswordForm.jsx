import { useState } from 'react';
import toast from 'react-hot-toast';
import apiClient from '../services/apiClient';

const EMPTY = { current: '', next: '', again: '' };
const FIELDS = [['current', 'Current password', 'current-password'], ['next', 'New password', 'new-password'], ['again', 'New password again', 'new-password']];

const PasswordForm = ({ onDone }) => {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const wrong = !form.current ? 'Enter your current password.' : form.next.length < 8 ? 'Your new password must be at least 8 characters.' : form.next !== form.again ? 'The new passwords do not match.' : '';
    setError(wrong);
    if (wrong) return;
    setBusy(true);
    try {
      const { data } = await apiClient.post('/auth/change-password', { currentPassword: form.current, newPassword: form.next });
      // Other devices were signed out; keep this one with its new token.
      if (data?.token) localStorage.setItem('dinexis_token', data.token);
      toast.success('Password changed');
      setForm(EMPTY); onDone?.();
    } catch (err) { setError(err.response?.data?.message || 'Your password could not be changed. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} noValidate className="dx-rise space-y-4 pt-2 pb-2">
      {FIELDS.map(([key, label, auto]) => <div key={key}><label htmlFor={`password-${key}`} className="dx-label">{label}</label><input id={`password-${key}`} type="password" autoComplete={auto} aria-describedby={key === 'next' ? 'password-hint' : undefined} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="dx-input" />{key === 'next' && <p id="password-hint" className="dx-hint">At least 8 characters.</p>}</div>)}
      {error && <p role="alert" className="dx-field-error">{error}</p>}
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
};

export default PasswordForm;
