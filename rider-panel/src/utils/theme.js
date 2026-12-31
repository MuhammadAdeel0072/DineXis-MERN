// The key is shared by the four apps, which live on one address in production.
const KEY = 'dinexis-theme';
export const isDark = () => document.documentElement.dataset.theme === 'dark';
export const onThemeChange = (listener) => {
  window.addEventListener(KEY, listener);
  return () => window.removeEventListener(KEY, listener);
};
export const setDark = (dark) => {
  const theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* private mode */ }
  window.dispatchEvent(new Event(KEY)); // every switch on the page follows
};
