// The key is shared by the four apps, which live on one address in production.
const KEY = 'dinexis-theme';
export const isDark = () => document.documentElement.dataset.theme === 'dark';
export const setDark = (dark) => {
  const theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* private mode */ }
};
