import { useId, useState } from 'react';
import { Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import { deviceTimeZone, timeZoneOptions, zoneLabel, zoneLongName } from '../utils/timezone';

const sameOffset = (a: string, b: string) => {
  const at = new Date();
  const fmt = (tz: string) => at.toLocaleString('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', day: 'numeric' });
  return fmt(a) === fmt(b);
};

const dismissKey = (saved: string, device: string) => `tz-dismissed:${saved}:${device}`;

/**
 * Asks a member to confirm their time zone the first time they sign in, and
 * again if their device moves to a different zone, so ride and event times
 * aren't read in the wrong one.
 */
export default function TimeZonePrompt({ className = '' }: { className?: string }) {
  const { user, updateUser } = useAuth();
  const id = useId();
  const device = deviceTimeZone();
  const [choosing, setChoosing] = useState(false);
  const [choice, setChoice] = useState(device);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dismissed, setDismissed] = useState(() => {
    try {
      return user?.timeZone ? localStorage.getItem(dismissKey(user.timeZone, device)) === '1' : false;
    } catch {
      return false;
    }
  });

  if (!user) return null;
  const saved = user.timeZone ?? null;
  const moved = saved !== null && !sameOffset(saved, device);
  if (saved && (!moved || dismissed)) return null;

  const save = async (tz: string) => {
    setSaving(true);
    setError('');
    try {
      const { user: updated } = await api.updateProfile({ timeZone: tz });
      updateUser({ timeZone: updated.timeZone });
      setChoosing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save your time zone');
    } finally {
      setSaving(false);
    }
  };

  const keep = () => {
    if (saved) {
      try {
        localStorage.setItem(dismissKey(saved, device), '1');
      } catch {
        // Not remembered; the prompt just comes back next visit
      }
    }
    setDismissed(true);
  };

  return (
    <section aria-labelledby={`${id}-title`} className={`card mb-6 border border-whitman-blue/40 p-4 sm:p-5 ${className}`}>
      <div className="flex items-start gap-3">
        <Clock size={22} className="mt-0.5 shrink-0 text-whitman-blue" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h2 id={`${id}-title`} className="font-semibold text-ink">
              {moved ? 'You might be in a different time zone' : 'Confirm your time zone'}
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              {moved
                ? `This device is set to ${zoneLongName(device)}, but your Quack time zone is ${zoneLongName(saved!)}. Ride and event times, and the times you post, use your Quack time zone.`
                : `Ride and event times are shown in your time zone, and the times you post are saved in it, so a 9 AM pickup means the same thing to everyone. This device says you’re on ${zoneLabel(device)}.`}
            </p>
          </div>
          {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
          {choosing ? (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                save(choice);
              }}
            >
              <div className="min-w-0 flex-1">
                <label htmlFor={`${id}-zone`} className="label">
                  Time zone
                </label>
                <select id={`${id}-zone`} className="input" value={choice} onChange={(e) => setChoice(e.target.value)} disabled={saving}>
                  {timeZoneOptions([device]).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button type="button" className="btn-secondary" disabled={saving} onClick={() => setChoosing(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary" disabled={saving} onClick={() => save(device)}>
                {moved ? `Switch to ${zoneLongName(device)}` : `Use ${zoneLongName(device)}`}
              </button>
              {moved && (
                <button type="button" className="btn-secondary" disabled={saving} onClick={keep}>
                  Keep {zoneLongName(saved!)}
                </button>
              )}
              <button type="button" className="btn-secondary" disabled={saving} onClick={() => { setChoice(saved ?? device); setChoosing(true); }}>
                Choose another
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
