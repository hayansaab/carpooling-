import { useState } from 'react';
import { Check } from 'lucide-react';
import { FEATURE_LABELS, FeatureKey, useSiteSettings } from '../../context/SiteSettingsContext';
import { Alert, PageHeader } from '../ui';

export default function WebsiteSettings() {
  const { siteFeatures: features, error: loadError, refresh, save } = useSiteSettings();
  const [busy, setBusy] = useState<FeatureKey | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const toggle = async (key: FeatureKey) => {
    if (!features || busy) return;
    setBusy(key); setError(''); setNotice('');
    try {
      await save(key, !features[key]);
      setNotice(`${FEATURE_LABELS[key]} turned ${features[key] ? 'off' : 'on'}.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save setting'); }
    finally { setBusy(null); }
  };
  return <div className="space-y-6">
    <PageHeader title="Website settings" description="Choose which sections are available to your community." />
    {(error || loadError) && <Alert onRetry={refresh}>{error || loadError}</Alert>}
    {notice && <p role="status" className="flex items-center gap-2 text-emerald-700"><Check size={18} aria-hidden="true" />{notice}</p>}
    <section className="card p-5 sm:p-6">
      <h2 className="text-subhead">Website sections</h2>
      <p className="mt-2 text-sm text-ink-soft">Turning a section off hides its tab and blocks access to its pages. Existing content is kept and returns when you turn it on again. Changes save immediately.</p>
      {!features ? <p role="status" className="mt-6">Loading settings…</p> : <ul className="mt-4 divide-y divide-line">
        {(Object.keys(FEATURE_LABELS) as FeatureKey[]).map((key) => <li key={key} className="flex items-center justify-between gap-4 py-5">
          <div><h3 className="font-semibold text-ink" id={`feature-${key}`}>{FEATURE_LABELS[key]}</h3><p className="text-sm text-ink-soft">{busy === key ? 'Saving…' : features[key] ? 'Available to members' : 'Turned off'}</p></div>
          <button type="button" role="switch" aria-checked={features[key]} aria-labelledby={`feature-${key}`} disabled={busy !== null} onClick={() => toggle(key)} className={`relative h-8 w-14 shrink-0 rounded-full border-2 transition-colors disabled:opacity-50 ${features[key] ? 'border-whitman-fill bg-whitman-fill' : 'border-slate-400 bg-slate-400'}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${features[key] ? 'left-0.5 translate-x-6' : 'left-0.5'}`} />
          </button>
        </li>)}
      </ul>}
    </section>
  </div>;
}
