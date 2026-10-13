import { useSyncExternalStore } from 'react';

// The saved choice is 'light' or 'dark'; with nothing saved the site follows
// the system setting. index.html applies the same rule before first paint so
// the page never flashes the wrong theme.
type Choice = 'light' | 'dark' | null;

const KEY = 'theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

let choice: Choice = (() => {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
})();

const systemTheme = () => (media.matches ? 'dark' : 'light');
const isDark = () => (choice ?? systemTheme()) === 'dark';

function apply() {
  document.documentElement.classList.toggle('dark', isDark());
  listeners.forEach((l) => l());
}

media.addEventListener('change', apply);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether dark mode is on, and a toggle that remembers the choice. */
export function useTheme() {
  const dark = useSyncExternalStore(subscribe, isDark);
  const toggle = () => {
    const next = dark ? 'light' : 'dark';
    // Picking the system's own theme goes back to following the system.
    choice = next === systemTheme() ? null : next;
    try {
      if (choice) localStorage.setItem(KEY, choice);
      else localStorage.removeItem(KEY);
    } catch {
      // Private mode: the choice lasts until reload.
    }
    apply();
  };
  return { dark, toggle };
}
