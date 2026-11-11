import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, Clock, Mail, Pencil, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import { Alert, Avatar, PageHeader, Spinner } from '../components/ui';
import AvatarPicker from '../components/AvatarPicker';
import { CLASS_YEARS } from '../utils/format';
import { timeZoneOptions, userTimeZone, zoneLongName } from '../utils/timezone';

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);

  // Form state
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [classYear, setClassYear] = useState(user?.classYear?.toString() || '');
  const [major, setMajor] = useState(user?.major || '');
  const [pronouns, setPronouns] = useState(user?.pronouns || '');

  useEffect(() => {
    if (isEditing) nameRef.current?.focus();
  }, [isEditing]);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(''), 4000);
    return () => clearTimeout(t);
  }, [success]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setError('');
    setSuccess('');

    try {
      const { user: updatedUser } = await api.updateProfile({
        name,
        phone: phone || null,
        classYear: classYear ? parseInt(classYear) : null,
        major: major || null,
        pronouns: pronouns || null,
      });
      updateUser(updatedUser);
      setIsEditing(false);
      setSuccess('Profile saved.');
      requestAnimationFrame(() => editButtonRef.current?.focus());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setIsSaving(false);
    }
  };

  // Saves on its own, separate from the profile form
  const [savingEmailPref, setSavingEmailPref] = useState(false);
  const [savingZone, setSavingZone] = useState(false);
  const [zoneSaved, setZoneSaved] = useState('');
  const currentZone = userTimeZone(user);
  const saveTimeZone = async (timeZone: string) => {
    setSavingZone(true);
    setError('');
    setZoneSaved('');
    try {
      const { user: updatedUser } = await api.updateProfile({ timeZone });
      updateUser(updatedUser);
      setZoneSaved(`Saved. Times now show in ${zoneLongName(timeZone)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update time zone');
    } finally {
      setSavingZone(false);
    }
  };
  const emailNotifications = user?.emailNotifications ?? true;
  const toggleEmailNotifications = async () => {
    setSavingEmailPref(true);
    setError('');
    try {
      const { user: updatedUser } = await api.updateProfile({ emailNotifications: !emailNotifications });
      updateUser(updatedUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update email setting');
    } finally {
      setSavingEmailPref(false);
    }
  };

  const handleCancel = () => {
    setName(user?.name || '');
    setPhone(user?.phone || '');
    setClassYear(user?.classYear?.toString() || '');
    setMajor(user?.major || '');
    setPronouns(user?.pronouns || '');
    setIsEditing(false);
    setError('');
    requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const notSet = <span className="font-normal text-ink-soft">Not set</span>;
  const details = [
    { label: 'Phone', value: user?.phone, hint: 'Shared only with confirmed ride partners.' },
    { label: 'Class year', value: user?.classYear ? `Class of ${user.classYear}` : null },
    { label: 'Major', value: user?.major },
    { label: 'Pronouns', value: user?.pronouns },
  ];

  return (
    <div className="max-w-3xl">
      <PageHeader title="Profile" description="This is what other students see on your rides and requests." />

      <div className="mb-4 space-y-3 empty:hidden">
        {error && <Alert>{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 border-b border-line p-6 sm:p-8">
          <Avatar name={user?.name ?? '?'} src={user?.avatarUrl} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-heading">{user?.name}</h2>
            <p className="truncate text-ink-soft">{user?.email}</p>
            {(user?.isVerified || user?.isAdmin) && (
              <div className="mt-2 flex flex-wrap gap-2">
                {user?.isVerified && (
                  <span className="badge-verified">
                    <BadgeCheck size={13} aria-hidden="true" />
                    Verified Whitman account
                  </span>
                )}
                {user?.isAdmin && (
                  <span className="badge bg-accent-100 text-accent-800">
                    <Shield size={13} aria-hidden="true" />
                    Admin
                  </span>
                )}
              </div>
            )}
          </div>
          {!isEditing && (
            <button ref={editButtonRef} type="button" onClick={() => setIsEditing(true)} className="btn-secondary">
              <Pencil size={16} aria-hidden="true" />
              Edit profile
            </button>
          )}
        </div>

        {isEditing ? (
          <form key="edit" onSubmit={handleSave} className="animate-fade-in p-6 sm:p-8" aria-busy={isSaving}>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="label">Photo</p>
                <AvatarPicker describedBy="photo-hint" />
                <p id="photo-hint" className="hint">
                  Helps drivers and riders recognize each other. Changes save right away.
                </p>
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="name">
                  Full name
                </label>
                <input
                  ref={nameRef}
                  id="name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input"
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="phone">
                  Phone
                </label>
                <input
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="input"
                  placeholder="509-555-0123"
                  aria-describedby="phone-hint"
                />
                <p id="phone-hint" className="hint">
                  Shared only with confirmed ride partners.
                </p>
              </div>
              <div>
                <label className="label" htmlFor="class-year">
                  Class year
                </label>
                <select
                  id="class-year"
                  value={classYear}
                  onChange={(e) => setClassYear(e.target.value)}
                  className="input"
                >
                  <option value="">Select year</option>
                  {CLASS_YEARS.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="major">
                  Major
                </label>
                <input
                  id="major"
                  type="text"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  className="input"
                />
              </div>
              <div>
                <label className="label" htmlFor="pronouns">
                  Pronouns
                </label>
                <input
                  id="pronouns"
                  type="text"
                  value={pronouns}
                  onChange={(e) => setPronouns(e.target.value)}
                  className="input"
                  placeholder="they/them, she/her, he/him"
                />
              </div>
            </div>

            <div className="mt-8 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={handleCancel} className="btn-secondary" disabled={isSaving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary sm:min-w-[140px]" disabled={isSaving}>
                {isSaving ? (
                  <>
                    <Spinner />
                    Saving…
                  </>
                ) : (
                  'Save changes'
                )}
              </button>
            </div>
          </form>
        ) : (
          <dl key="view" className="animate-fade-in grid gap-x-8 gap-y-6 p-6 sm:grid-cols-2 sm:p-8">
            {details.map(({ label, value, hint }) => (
              <div key={label}>
                <dt className="text-sm text-ink-soft">{label}</dt>
                <dd className="mt-1 font-semibold text-ink">{value || notSet}</dd>
                {hint && <dd className="mt-1 text-sm text-ink-soft">{hint}</dd>}
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="card mt-6 flex items-center gap-4 p-6 sm:p-8">
        <Mail size={20} className="shrink-0 text-ink-soft" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p id="email-pref-label" className="font-semibold text-ink">
            Email me about activity
          </p>
          <p id="email-pref-hint" className="text-sm text-ink-soft">
            Seat requests, marketplace offers, housing inquiries, and answers to yours. You’ll always see them in the app too.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={emailNotifications}
          aria-labelledby="email-pref-label"
          aria-describedby="email-pref-hint"
          onClick={toggleEmailNotifications}
          disabled={savingEmailPref}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-base disabled:opacity-60 ${
            emailNotifications ? 'bg-whitman-fill' : 'bg-line'
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-base ease-out-soft ${
              emailNotifications ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      <div className="card mt-6 flex items-start gap-4 p-6 sm:p-8">
        <Clock size={20} className="mt-1 shrink-0 text-ink-soft" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <label htmlFor="profile-zone" className="font-semibold text-ink">
            Time zone
          </label>
          <p id="profile-zone-hint" className="text-sm text-ink-soft">
            Ride times are shown in this zone, and new rides you post start in it.
          </p>
          <select
            id="profile-zone"
            className="input mt-3"
            value={currentZone}
            onChange={(e) => saveTimeZone(e.target.value)}
            disabled={savingZone}
            aria-describedby="profile-zone-hint"
          >
            {timeZoneOptions([currentZone]).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {zoneSaved && <p role="status" className="mt-2 text-sm text-ink-soft">{zoneSaved}</p>}
        </div>
      </div>
    </div>
  );
}
