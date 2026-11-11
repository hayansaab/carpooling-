import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { normalizeEmail, useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import AuthShell from '../components/AuthShell';
import PasswordInput from '../components/PasswordInput';
import { Alert, Spinner } from '../components/ui';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const setup = params.get('setup') === '1';
  const { resetPassword } = useAuth();

  const [email, setEmail] = useState<string>((location.state as { email?: string } | null)?.email ?? params.get('email') ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmTouched, setConfirmTouched] = useState(false);

  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const inFlight = useRef(false);

  const mismatch = confirmTouched && confirmPassword.length > 0 && password !== confirmPassword;

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError('');
    setIsLoading(true);
    try {
      await api.forgotPassword({ email: normalizeEmail(email) });
      setCodeSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset code');
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setConfirmTouched(true);
    if (password !== confirmPassword || inFlight.current) return;

    inFlight.current = true;
    setIsLoading(true);
    try {
      await resetPassword(email, code, password);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  };

  const status = isLoading ? (codeSent ? 'Resetting your password…' : 'Sending your code…') : null;

  return (
    <AuthShell driving={isLoading} status={status}>
      {!codeSent ? (
        <>
          <h1 className="text-heading">{setup ? 'Set up your account' : 'Reset your password'}</h1>
          <p className="mt-1.5 text-ink-soft">Enter your account email and we’ll send you a 6-digit code.</p>

          {error && <Alert className="mt-6">{error}</Alert>}

          <form onSubmit={handleSendCode} className="mt-6 space-y-5" aria-busy={isLoading}>
            <div>
              <label className="label" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
                placeholder="you@whitman.edu"
                required
              />
            </div>

            <button type="submit" disabled={isLoading} data-loading={isLoading || undefined} className="btn-primary w-full">
              {isLoading ? (
                <>
                  <Spinner />
                  Sending code…
                </>
              ) : (
                'Send reset code'
              )}
            </button>
          </form>
        </>
      ) : (
        <>
          <h1 className="text-heading">Set a new password</h1>
          <p className="mt-1.5 text-ink-soft">
            If an account exists for <strong className="font-semibold text-ink">{email}</strong>, we sent it a
            6-digit code. The code expires in 10 minutes.
          </p>

          {error && <Alert className="mt-6">{error}</Alert>}

          <form onSubmit={handleReset} className="mt-6 space-y-5" aria-busy={isLoading}>
            <div>
              <label className="label" htmlFor="code">
                Reset code
              </label>
              <input
                id="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="input text-center text-xl font-semibold tracking-[0.5em]"
                placeholder="000000"
                required
                pattern="\d{6}"
                maxLength={6}
                // The email step just unmounted, so focus would otherwise fall to <body>.
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
              />
            </div>

            <div>
              <label className="label" htmlFor="new-password">
                New password
              </label>
              <PasswordInput
                id="new-password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                aria-describedby="new-password-hint"
                required
              />
              <p id="new-password-hint" className="hint">
                At least 8 characters.
              </p>
            </div>

            <div>
              <label className="label" htmlFor="confirm-password">
                Confirm new password
              </label>
              <PasswordInput
                id="confirm-password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onBlur={() => setConfirmTouched(true)}
                minLength={8}
                aria-invalid={mismatch}
                aria-describedby={mismatch ? 'confirm-error' : undefined}
                required
              />
              {mismatch && (
                <p id="confirm-error" className="field-error">
                  <AlertCircle size={14} aria-hidden="true" />
                  Passwords don’t match.
                </p>
              )}
            </div>

            <button type="submit" disabled={isLoading || code.length !== 6} data-loading={isLoading || undefined} className="btn-primary w-full">
              {isLoading ? (
                <>
                  <Spinner />
                  Resetting…
                </>
              ) : (
                'Reset password'
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setCodeSent(false);
                setCode('');
                setError('');
              }}
              className="btn-ghost w-full"
              disabled={isLoading}
            >
              Use a different email or resend code
            </button>
          </form>
        </>
      )}

      <p className="mt-8 text-center text-ink-soft">
        Remembered it?{' '}
        <Link to="/login" className="link">
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}
