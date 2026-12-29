import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import PasswordForm from '../components/PasswordForm';
import { Loading, PageHead, Sheet, Toggle } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useCart } from '../hooks/useCart';
import apiClient from '../services/apiClient';
import { money } from '../utils/money';
import { isDark, setDark } from '../utils/theme';

const Wallet = ({ balance, onDone }) => {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const topUp = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!(Number(amount) > 0)) { setError('Enter an amount greater than 0.'); return; }
    setBusy(true); setError('');
    try {
      await apiClient.post('/subscriptions/wallet/topup', { amount: Number(amount) });
      toast.success(`${money(amount)} added to your wallet`);
      setAmount(''); setOpen(false);
      await onDone();
    } catch (err) { setError(err.response?.data?.message || 'Your wallet could not be topped up. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <section aria-label="Wallet" className="bg-night text-cream rounded-[28px] p-5 md:p-7">
      <p className="text-sm">Wallet balance</p>
      <p className="font-head font-extrabold text-[2.5rem] leading-tight mt-1 mb-3 dx-break">{money(balance)}</p>
      {open ? (
        <form onSubmit={topUp} noValidate className="dx-rise">
          <label htmlFor="topup" className="block mb-2">Amount in rupees</label>
          <div className="flex gap-2.5"><input id="topup" type="number" min="1" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? 'topup-error' : undefined} className="dx-input flex-1" /><button type="submit" disabled={busy} className="dx-btn-primary">{busy ? 'Adding…' : 'Top up'}</button></div>
          {error && <p id="topup-error" role="alert" className="mt-2 text-sm text-[#ffb8b0]">{error}</p>}
        </form>
      ) : <button type="button" onClick={() => setOpen(true)} className="dx-btn-primary dx-small">Top up</button>}
    </section>
  );
};

const Settings = () => {
  const { user, loading, logout, updateProfile, refreshProfile } = useAuth();
  const { dispatch } = useCart();
  const navigate = useNavigate();
  const [dark, setDarkNow] = useState(isDark);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <div className="dx-narrow py-8"><Loading label="Loading your settings" /></div>;

  const setEmails = async (emailUpdates) => {
    if (saving) return;
    setSaving(true);
    try { await updateProfile({ emailUpdates }, emailUpdates ? 'We will email you about your orders' : 'No more emails about your orders'); await refreshProfile(); } catch { /* updateProfile says what went wrong */ } finally { setSaving(false); }
  };
  const close = () => { if (!busy) { setDeleting(false); setTyped(''); setError(''); } };
  const remove = async () => {
    if (busy || typed !== 'DELETE') return;
    setBusy(true); setError('');
    try {
      await apiClient.delete('/auth/delete');
      toast.success('Your account was deleted');
      dispatch({ type: 'FORGET_CART' });
      logout();
      navigate('/');
    } catch (err) { setError(err.response?.data?.message || 'Your account could not be deleted. Please try again.'); } finally { setBusy(false); }
  };

  return (
    <div className="dx-narrow pb-10">
      <PageHead title="Settings" backTo="/profile" />
      <div className="space-y-4">
        <Wallet balance={user?.walletBalance || 0} onDone={refreshProfile} />
        <section aria-label="Preferences" className="dx-card px-5 py-3">
          <Toggle label="Email me about my orders" checked={user?.emailUpdates !== false} disabled={saving} onChange={setEmails} />
          <Toggle label="Dark theme" checked={dark} onChange={(on) => { setDark(on); setDarkNow(on); }} />
          <button type="button" aria-expanded={password} onClick={() => setPassword(!password)} className="w-full flex items-center justify-between gap-4 min-h-[52px] text-left">Change password<ChevronRight className={`w-5 h-5 transition-transform duration-200 ${password ? 'rotate-90' : ''}`} aria-hidden="true" /></button>
          {password && <PasswordForm onDone={() => setPassword(false)} />}
        </section>
        <button type="button" onClick={() => setDeleting(true)} className="dx-btn-danger w-full">Delete account</button>
      </div>
      <Sheet open={deleting} title="Delete your account?" onClose={close}>
        <p className="dx-help mb-4">This deletes your profile, addresses and notifications, with any points and wallet balance, and cannot be undone. The restaurant keeps its records of past orders and bookings, without your name. An open order, booking or meal plan has to be finished or cancelled first.</p>
        <label htmlFor="delete-confirm" className="dx-label">Type DELETE to confirm</label>
        <input id="delete-confirm" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className="dx-input" />
        {error && <p role="alert" className="dx-field-error">{error}</p>}
        <div className="space-y-3 mt-5"><button type="button" onClick={remove} disabled={typed !== 'DELETE' || busy} className="dx-btn-danger w-full">{busy ? 'Deleting…' : 'Delete my account'}</button><button type="button" onClick={close} className="dx-btn-ghost w-full">Keep my account</button></div>
      </Sheet>
    </div>
  );
};

export default Settings;
