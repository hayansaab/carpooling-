import type { CapacitorConfig } from '@capacitor/cli';

// The iOS app wraps this same frontend. `npm run build:ios` builds it against
// the live API (the app loads from capacitor://localhost, so it needs the full
// URL) and copies it into ../ios.
const config: CapacitorConfig = {
  appId: 'edu.whitman.quack',
  appName: 'Quack',
  webDir: 'dist',
  ios: {
    path: '../ios',
    contentInset: 'never',
  },
};

export default config;
