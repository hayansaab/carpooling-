import { FormEvent, useState } from 'react';
import { api } from '../../utils/api';
import { FEATURE_KEYS, FEATURE_LABELS, FeatureKey } from '../../context/SiteSettingsContext';
import type { AdminMember } from './MembersSection';

type Choice = 'keep' | 'allow' | 'block';

/** Short summary of a member's sections, or null when they have full access. */
export function accessSummary(blocked: string[]): string | null {
  const allowed = FEATURE_KEYS.filter((key) => !blocked.includes(key));
  if (allowed.length === FEATURE_KEYS.length) return null;
  if (allowed.length === 0) return 'No sections';
  return `Only ${allowed.map((key) => FEATURE_LABELS[key]).join(', ')}`;
}

/**
 * Opens or closes sections for one member, or for several at once. For a group,
 * each section starts at "No change" so only what the admin picks is touched.
 */
export default function AccessEditor({
  members,
  onSaved,
  onCancel,
}: {
  members: AdminMember[];
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const single = members.length === 1 ? members[0] : null;
  const [choices, setChoices] = useState<Record<FeatureKey, Choice>>(() =>
    Object.fromEntries(
      FEATURE_KEYS.map((key) => [key, single ? (single.blockedFeatures.includes(key) ? 'block' : 'allow') : 'keep'])
    ) as Record<FeatureKey, Choice>
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const setAll = (choice: Choice) => setChoices(Object.fromEntries(FEATURE_KEYS.map((key) => [key, choice])) as Record<FeatureKey, Choice>);
  const allow = FEATURE_KEYS.filter((key) => choices[key] === 'allow');
  const block = FEATURE_KEYS.filter((key) => choices[key] === 'block');
  const nothingChosen = allow.length + block.length === 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || nothingChosen) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.updateMemberAccess(members.map((m) => m.id), allow, block);
      const parts = [single ? `Access updated for ${single.name}.` : `Access updated for ${result.updated} ${result.updated === 1 ? 'member' : 'members'}.`];
      if (!single && result.unchanged) parts.push(`${result.unchanged} already had these settings.`);
      if (result.skippedAdmins) parts.push(`${result.skippedAdmins} admin${result.skippedAdmins === 1 ? ' was' : 's were'} skipped; admins always have full access.`);
      onSaved(parts.join(' '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update access');
    } finally {
      setBusy(false);
    }
  };

  const options: { value: Choice; label: string }[] = [
    ...(single ? [] : [{ value: 'keep' as const, label: 'No change' }]),
    { value: 'allow', label: 'Allow' },
    { value: 'block', label: 'Block' },
  ];

  return (
    <form onSubmit={submit} className="card space-y-4 border border-line p-5" aria-labelledby="access-editor-title">
      <div>
        <h2 id="access-editor-title" className="text-subhead">
          {single ? `Section access for ${single.name}` : `Section access for ${members.length} members`}
        </h2>
        <p className="mt-1 break-words text-sm text-ink-soft">
          {single
            ? `${single.email}. Blocked sections disappear from their menus and their account can’t use them.`
            : 'Only the sections you change are updated; everything left at “No change” stays as it is for each member.'}
        </p>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary min-h-[36px] px-3 text-sm" disabled={busy} onClick={() => setAll('allow')}>Allow all</button>
        <button type="button" className="btn-secondary min-h-[36px] px-3 text-sm" disabled={busy} onClick={() => setAll('block')}>Block all</button>
        {!single && <button type="button" className="btn-secondary min-h-[36px] px-3 text-sm" disabled={busy} onClick={() => setAll('keep')}>Reset to no change</button>}
      </div>
      <div className="divide-y divide-line rounded-control border border-line">
        {FEATURE_KEYS.map((key) => (
          <fieldset key={key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <legend className="sr-only">{FEATURE_LABELS[key]}</legend>
            <span aria-hidden="true" className="font-semibold text-ink">{FEATURE_LABELS[key]}</span>
            <div className="flex flex-wrap gap-4">
              {options.map((option) => (
                <label key={option.value} className="flex min-h-[32px] cursor-pointer items-center gap-2 text-sm text-ink">
                  <input
                    type="radio"
                    name={`access-${key}`}
                    value={option.value}
                    checked={choices[key] === option.value}
                    onChange={() => setChoices((c) => ({ ...c, [key]: option.value }))}
                    disabled={busy}
                    className="h-4 w-4"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="flex gap-3">
        <button type="submit" className="btn-primary" disabled={busy || nothingChosen}>{busy ? 'Saving…' : 'Save access'}</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
