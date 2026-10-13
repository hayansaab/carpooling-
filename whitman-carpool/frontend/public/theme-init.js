// Set the theme before first paint; src/hooks/useTheme.ts owns it after.
// A file rather than an inline script so the Content-Security-Policy can forbid inline scripts.
try {
  var saved = localStorage.getItem('theme');
  var dark = saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  if (dark) document.documentElement.classList.add('dark');
} catch (e) {}
