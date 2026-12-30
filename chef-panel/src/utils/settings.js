// What this screen does, kept on this device.
const KEY = 'chefSettings';
const FIRST = { sound: true, lateSound: true, notifications: true };

export const readSettings = () => {
  try { return { ...FIRST, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return FIRST; }
};
export const saveSettings = (settings) => {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); return true; } catch { return false; }
};
