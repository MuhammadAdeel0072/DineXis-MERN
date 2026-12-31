import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Armchair, Bell, Calendar, Camera, ChevronRight, CircleHelp, Heart, LogOut, MapPin, Pencil, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import AddressBook from '../components/AddressBook';
import LoyaltyPanel from '../components/LoyaltyPanel';
import { Avatar } from '../components/Navbar';
import { ActionBar, Loading, PageHead, Sheet } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useCart } from '../hooks/useCart';
import { useNotices } from '../hooks/useNotices';
import { PHONE_HELP, mobileNumber, savedPhone } from '../utils/phone';

const LINKS = [
  ['Meal plans', '/plans', Calendar], ['Addresses', '/profile?tab=address', MapPin], ['Favourites', '/favourites', Heart], ['My bookings', '/reservation?tab=bookings', Armchair],
  ['Wallet and settings', '/settings', Wallet], ['Notifications', '/notifications', Bell], ['Help', '/help', CircleHelp],
];
// Older links to parts of this page that are pages of their own now.
const MOVED = { orders: '/order-history', bookings: '/reservation?tab=bookings', security: '/settings', notifications: '/settings' };

/** Name, phone and picture. */
const Details = ({ user, updateProfile, refreshProfile }) => {
  // What was typed; the profile, which loads in the background, fills the rest.
  const [typed, setTyped] = useState({});
  const form = { firstName: user?.firstName || '', lastName: user?.lastName || '', phone: savedPhone(user), ...typed };
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!form.firstName.trim()) { setError('Enter your first name.'); return; }
    const phone = mobileNumber(form.phone);
    if (form.phone.trim() && !phone) { setError(PHONE_HELP); return; }
    setBusy('details'); setError('');
    try {
      await updateProfile({ firstName: form.firstName.trim(), lastName: form.lastName.trim(), phone }, 'Your details are saved');
      await refreshProfile();
      setTyped({});
    } catch (err) { setError(err.response?.data?.message || 'Your details could not be saved. Please try again.'); } finally { setBusy(''); }
  };
  const readPicture = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
  const setPicture = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    if (!file.type.startsWith('image/')) { toast.error('Please choose a picture.'); return; }
    setBusy('picture');
    try { await updateProfile({ avatar: await readPicture(file) }, 'Your picture is saved'); await refreshProfile(); } catch { /* updateProfile says what went wrong */ } finally { setBusy(''); }
  };
  return (
    <form onSubmit={save} noValidate className="dx-card p-5 md:p-6 space-y-4">
      <div className="flex items-center gap-4"><Avatar user={user} className="w-20 h-20 text-2xl" /><label className="dx-btn-ghost dx-small cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-info"><Camera className="w-4 h-4" aria-hidden="true" />{busy === 'picture' ? 'Saving…' : 'Change picture'}<input type="file" accept="image/*" onChange={setPicture} className="sr-only" /></label></div>
      <div className="grid md:grid-cols-2 gap-4">
        <div><label htmlFor="first-name" className="dx-label">First name</label><input id="first-name" autoComplete="given-name" aria-invalid={Boolean(error) && !form.firstName.trim()} value={form.firstName} onChange={(e) => setTyped({ ...typed, firstName: e.target.value })} className="dx-input" /></div>
        <div><label htmlFor="last-name" className="dx-label">Last name</label><input id="last-name" autoComplete="family-name" value={form.lastName} onChange={(e) => setTyped({ ...typed, lastName: e.target.value })} className="dx-input" /></div>
      </div>
      <div><label htmlFor="phone" className="dx-label">Phone number</label><input id="phone" type="tel" autoComplete="tel" placeholder="0300 1234567" aria-invalid={error === PHONE_HELP} value={form.phone} onChange={(e) => setTyped({ ...typed, phone: e.target.value })} className="dx-input" /></div>
      <div><p className="dx-label">Email</p><p className="dx-break">{user?.email}</p><p className="dx-hint !mt-0.5">You sign in with this address. It cannot be changed here.</p></div>
      {error && <p role="alert" className="dx-field-error">{error}</p>}
      <ActionBar><button type="submit" disabled={Boolean(busy)} className="dx-btn-primary w-full">{busy === 'details' ? 'Saving…' : 'Save changes'}</button></ActionBar>
    </form>
  );
};

const Profile = () => {
  const { user, loading, logout, updateProfile, refreshProfile } = useAuth();
  const { dispatch } = useCart();
  const { unread } = useNotices();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [leaving, setLeaving] = useState(false);
  const tab = params.get('tab');

  if (MOVED[tab]) return <Navigate to={MOVED[tab]} replace />;
  if (loading) return <div className="dx-narrow py-8"><Loading label="Loading your profile" /></div>;
  if (tab === 'address') return <div className="dx-narrow pb-8"><PageHead title="Addresses" backTo="/profile" /><AddressBook addresses={user?.addresses || []} onChanged={refreshProfile} /></div>;
  if (tab === 'points') return <div className="dx-narrow pb-8"><PageHead title="Points and rewards" backTo="/profile" /><LoyaltyPanel /></div>;
  if (tab === 'personal') return <div className="dx-narrow pb-8"><PageHead title="My details" backTo="/profile" /><Details user={user} updateProfile={updateProfile} refreshProfile={refreshProfile} /></div>;

  const signOut = () => { dispatch({ type: 'FORGET_CART' }); logout(); navigate('/'); };
  return (
    <div className="dx-narrow pb-8">
      <PageHead title="Profile" className="!pb-4" />
      <Link to="/profile?tab=personal" aria-label="Change my details" className="flex items-center gap-4 mb-5 rounded-2xl group">
        <Avatar user={user} className="w-16 h-16 text-lg" />
        <span className="flex-1 min-w-0"><span className="block font-head font-extrabold text-[1.625rem] leading-tight dx-break">{[user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Welcome'}</span><span className="block text-sm text-soft dx-break">{user?.email}</span></span>
        <span className="dx-touch inline-flex items-center justify-center rounded-full group-hover:bg-tint"><Pencil className="w-5 h-5" aria-hidden="true" /></span>
      </Link>
      <Link to="/profile?tab=points" className="flex items-center justify-between gap-4 bg-peach rounded-3xl px-5 py-4 mb-4 transition duration-200 hover:shadow-float">
        <span><span className="block font-bold text-lg">{(user?.loyaltyPoints || 0).toLocaleString('en-US')} points</span><span className="block text-sm text-soft">{user?.loyaltyTier ? `${user.loyaltyTier} member` : 'See what they are worth'}</span></span><ChevronRight className="w-5 h-5" aria-hidden="true" />
      </Link>
      <nav aria-label="My account" className="dx-card px-4 py-2">
        <ul className="divide-y divide-line">
          {LINKS.map(([name, to, Icon]) => <li key={name}><Link to={to} className="flex items-center gap-4 min-h-[64px] font-medium hover:text-rust"><span className="dx-tile"><Icon className="w-5 h-5" aria-hidden="true" /></span><span className="flex-1">{name}{name === 'Notifications' && unread > 0 && <span className="dx-badge dx-badge-brand ml-3">{unread} new</span>}</span><ChevronRight className="w-5 h-5" aria-hidden="true" /></Link></li>)}
        </ul>
      </nav>
      <button type="button" onClick={() => setLeaving(true)} className="dx-link mt-4 px-4"><LogOut className="w-5 h-5" aria-hidden="true" />Sign out</button>
      <Sheet open={leaving} title="Sign out?" onClose={() => setLeaving(false)}>
        <p className="dx-help mb-5">Your cart waits for you until you sign in again.</p>
        <div className="space-y-3"><button type="button" onClick={signOut} className="dx-btn-primary w-full">Sign out</button><button type="button" onClick={() => setLeaving(false)} className="dx-btn-ghost w-full">Stay signed in</button></div>
      </Sheet>
    </div>
  );
};

export default Profile;
