import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { api } from '../utils/api';

export type FeatureKey = 'rides' | 'housing' | 'marketplace' | 'lostFound' | 'events';
export type SiteFeatures = Record<FeatureKey, boolean>;
export const FEATURE_LABELS: Record<FeatureKey, string> = { rides: 'Rides', housing: 'Housing', marketplace: 'Marketplace', lostFound: 'Lost & found', events: 'Events' };

export function featureForPath(path: string): FeatureKey | null {
  if (/^\/(rides|post-ride|my-rides|requests)(\/|$)/.test(path)) return 'rides';
  if (/^\/housing(\/|$)/.test(path)) return 'housing';
  if (/^\/marketplace(\/|$)/.test(path)) return 'marketplace';
  if (/^\/lost-found(\/|$)/.test(path)) return 'lostFound';
  if (/^\/events(\/|$)/.test(path)) return 'events';
  return null;
}

const Context = createContext<{
  features: SiteFeatures | null; error: string; refresh: () => void;
  save: (key: FeatureKey, enabled: boolean) => Promise<void>;
} | null>(null);

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const [features, setFeatures] = useState<SiteFeatures | null>(null);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const saving = useRef(false);
  const refresh = useCallback(async () => {
    if (saving.current) return;
    const current = ++generation.current;
    try {
      const data = await api.getSiteSettings();
      if (current === generation.current) { setFeatures(data.features); setError(''); }
    } catch {
      if (current === generation.current) setError('Could not load website settings. Please retry.');
    }
  }, []);
  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); ++generation.current; };
  }, [refresh]);
  const save = async (key: FeatureKey, enabled: boolean) => {
    if (saving.current) throw new Error('A setting is already being saved.');
    saving.current = true;
    ++generation.current;
    try {
      const data = await api.updateSiteSetting(key, enabled);
      setFeatures(data.features);
      setError('');
    } finally { saving.current = false; }
  };
  return <Context.Provider value={{ features, error, refresh, save }}>{children}</Context.Provider>;
}

export function useSiteSettings() {
  const value = useContext(Context);
  if (!value) throw new Error('SiteSettingsProvider is required');
  return value;
}
