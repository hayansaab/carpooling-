import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/AuthShell';
import PasswordInput from '../components/PasswordInput';
import { Alert, Spinner } from '../components/ui';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, verify } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');

  const [requiresVerification, setRequiresVerification] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  // Guards against a second submit landing before React re-renders the disabled button.
  const inFlight = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError('');
    setIsLoading(true);

    try {
      const response = await login(email, password);
      if (response && response.status === 'pending_verification') {
        setRequiresVerification(true);
      } else {
        navigate('/');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed. Check your connection and try again.');
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError('');
    setIsLoading(true);

    try {
      await verify(email, verificationCode);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  };

  const status = isLoading ? (requiresVerification ? 'Checking your code…' : 'Signing you in…') : null;

  return (
    <AuthShell driving={isLoading} status={status}>
      {!requiresVerification ? (
        <>
          <h1 className="text-heading">Sign in</h1>
          <p className="mt-1.5 text-ink-soft">Use your Whitman or admin-invited email and password.</p>

          {error && (
            <Alert className="mt-6">
              {error}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5" aria-busy={isLoading}>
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

            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <label className="label mb-0" htmlFor="password">
                  Password
                </label>
                <Link to="/forgot-password" state={{ email }} className="link text-sm">
                  Forgot password?
                </Link>
              </div>
              <PasswordInput
                id="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button type="submit" disabled={isLoading} data-loading={isLoading || undefined} className="btn-primary w-full">
              {isLoading ? (
                <>
                  <Spinner />
                  Signing in…
                </>
              ) : (
                'Sign in'
              )}
            </button>
          </form>

          <p className="mt-8 text-center text-ink-soft">
            New to Quack?{' '}
            <Link to="/register" className="link">
              Create an account
            </Link>
          </p>
        </>
      ) : (
        <>
          <h1 className="text-heading">Check your email</h1>
          <p className="mt-1.5 text-ink-soft">
            We sent a 6-digit code to <strong className="font-semibold text-ink">{email}</strong>. Enter it to
            finish signing in.
          </p>

          {error && (
            <Alert className="mt-6">
              {error}
            </Alert>
          )}

          <form onSubmit={handleVerify} className="mt-6 space-y-5" aria-busy={isLoading}>
            <div>
              <label className="label" htmlFor="code">
                Verification code
              </label>
              <input
                id="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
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

            <button
              type="submit"
              disabled={isLoading || verificationCode.length !== 6}
              data-loading={isLoading || undefined}
              className="btn-primary w-full"
            >
              {isLoading ? (
                <>
                  <Spinner />
                  Checking code…
                </>
              ) : (
                'Verify and sign in'
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setRequiresVerification(false);
                setError('');
              }}
              className="btn-ghost w-full"
              disabled={isLoading}
            >
              Back to sign in
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
