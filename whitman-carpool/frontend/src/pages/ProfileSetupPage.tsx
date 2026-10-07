import { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import { CLASS_YEARS } from '../utils/format';
import AuthShell from '../components/AuthShell';
import AvatarPicker from '../components/AvatarPicker';
import { Alert, Spinner } from '../components/ui';

/** Shown after signing up, and to anyone without a photo, before they can use the app. */
export default function ProfileSetupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, updateUser, logout } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [classYear, setClassYear] = useState(user?.classYear?.toString() || '');
  const [major, setMajor] = useState(user?.major || '');
  const [pronouns, setPronouns] = useState(user?.pronouns || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const inFlight = useRef(false);

  const hasPhoto = !!user?.avatarUrl;
  // Back to wherever they were headed before being sent here.
  const next = (location.state as { from?: string } | null)?.from ?? '/rides';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPhoto || inFlight.current) return;
    inFlight.current = true;
    setError('');
    setIsSaving(true);
    try {
      const { user: updated } = await api.updateProfile({
        name: name.trim(),
        classYear: classYear ? parseInt(classYear) : null,
        major: major.trim() || null,
        pronouns: pronouns.trim() || null,
        phone: phone.trim() || null,
      });
      updateUser(updated);
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save your profile');
    } finally {
      inFlight.current = false;
      setIsSaving(false);
    }
  };

  return (
    <AuthShell driving={isSaving} status={isSaving ? 'Saving your profile…' : null}>
      <h1 className="text-heading">Set up your profile</h1>
      <p className="mt-1.5 text-ink-soft">This is what other students see on your rides and requests.</p>

      {error && <Alert className="mt-6">{error}</Alert>}

      <form onSubmit={handleSubmit} className="mt-6 space-y-5" aria-busy={isSaving}>
        <div>
          <p className="label">Photo</p>
          <AvatarPicker describedBy="photo-hint" />
          <p id="photo-hint" className="hint">
            Required. A clear photo of your face helps drivers and riders find each other.
          </p>
        </div>

        <div>
          <label className="label" htmlFor="name">
            Full name
          </label>
          <input
            id="name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="input"
            minLength={2}
            required
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="class-year">
              Class year
            </label>
            <select id="class-year" value={classYear} onChange={(e) => setClassYear(e.target.value)} className="input">
              <option value="">Select year</option>
              {CLASS_YEARS.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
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
              placeholder="they/them"
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="major">
            Major <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <input id="major" type="text" value={major} onChange={(e) => setMajor(e.target.value)} className="input" />
        </div>

        <div>
          <label className="label" htmlFor="phone">
            Phone <span className="font-normal text-ink-soft">(optional)</span>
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

        <button
          type="submit"
          disabled={!hasPhoto || isSaving}
          data-loading={isSaving || undefined}
          className="btn-primary w-full"
          aria-describedby={hasPhoto ? undefined : 'continue-hint'}
        >
          {isSaving ? (
            <>
              <Spinner />
              Saving…
            </>
          ) : (
            'Continue'
          )}
        </button>
        {!hasPhoto && (
          <p id="continue-hint" className="hint text-center">
            Add a photo to continue.
          </p>
        )}
      </form>

      <p className="mt-8 text-center text-ink-soft">
        Not you?{' '}
        <button type="button" onClick={logout} className="link">
          Sign out
        </button>
      </p>
    </AuthShell>
  );
}
