// Native-only setup for the iOS app. On the web this does nothing.

import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

export function setUpNative() {
  if (!Capacitor.isNativePlatform()) return;

  // The page draws under the status bar, so its text follows the theme.
  const root = document.documentElement;
  const sync = () => StatusBar.setStyle({ style: root.classList.contains('dark') ? Style.Dark : Style.Light }).catch(() => {});
  sync();
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] });
}
