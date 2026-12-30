import { useState } from 'react';
import toast from 'react-hot-toast';
import PasswordForm from '../components/PasswordForm';
import { Card, Toggle } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { readSettings, saveSettings } from '../utils/settings';
import { isDark, setDark } from '../utils/theme';

/** Each switch is kept on this device at once. */
const Settings = () => {
  const { user, logout } = useAuth();
  const [settings, setSettings] = useState(readSettings);
  const [dark, setDarkNow] = useState(isDark);
  const set = (key) => (on) => {
    const next = { ...settings, [key]: on };
    if (saveSettings(next)) setSettings(next);
    else toast.error('This device does not allow settings to be kept.');
  };
  return (
    <>
      <h1 className="sr-only">Settings</h1>
      <div className="grid gap-4 items-start lg:grid-cols-[1.08fr_1fr]">
        <Card title="This screen">
          <Toggle label="Sound for new orders" checked={settings.sound} onChange={set('sound')} />
          <Toggle label="Sound when an order is late" checked={settings.lateSound} onChange={set('lateSound')} />
          <Toggle label="Show messages on screen" checked={settings.notifications} onChange={set('notifications')} />
          <Toggle label="Dark theme" checked={dark} onChange={(on) => { setDark(on); setDarkNow(on); }} />
        </Card>
        <div className="space-y-4 min-w-0">
          <Card title={[user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Your account'}>
            <p className="dx-text text-soft dx-break mb-4">{user?.role === 'admin' ? 'Owner' : 'Chef'}{user?.email && ` · ${user.email}`}</p>
            <button type="button" onClick={logout} className="dx-btn-danger dx-big">Sign out</button>
          </Card>
          <Card title="Change password"><PasswordForm /></Card>
        </div>
      </div>
    </>
  );
};

export default Settings;
