// Runs before the first paint, so the page never shows the wrong theme.
// Cream is the design's own look; dark only when someone chose it in Settings.
(function () {
  var theme = 'light';
  try { if (localStorage.getItem('dinexis-theme') === 'dark') theme = 'dark'; } catch { /* private mode */ }
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
})();
