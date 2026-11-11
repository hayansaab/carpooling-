import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/AuthShell';
import PasswordInput from '../components/PasswordInput';
import { Alert, Spinner } from '../components/ui';

export default function RegisterPage() {
  const navigate = useNavigate();
  const { register, verify } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [touched, setTouched] = useState({ email: false, password: false });

  const [requiresVerification, setRequiresVerification] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const inFlight = useRef(false);

  const isValidEmail = email.trim().toLowerCase().endsWith('@whitman.edu');
  const isValidPassword = password.length >= 8;
  const emailError = touched.email && email && !isValidEmail ? 'Use your @whitman.edu email address.' : '';
  const passwordError = touched.password && password && !isValidPassword ? 'Use at least 8 characters.' : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ email: true, password: true });
    setError('');
    if (!isValidEmail || !isValidPassword || inFlight.current) return;

    inFlight.current = true;
    setIsLoading(true);
    try {
      const response = await register(email, password, name);
      if (response && response.status === 'pending_verification') {
        setRequiresVerification(true);
      } else {
        navigate('/');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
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
      navigate('/welcome');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  };

  const status = isLoading
    ? requiresVerification
      ? 'Checking your code…'
      : 'Creating your account…'
    : null;

  return (
    <AuthShell driving={isLoading} status={status}>
      {!requiresVerification ? (
        <>
          <h1 className="text-heading">Create your account</h1>
          <p className="mt-1.5 text-ink-soft">You’ll need a Whitman email. We’ll send a code to confirm it.</p>

          {error && <Alert className="mt-6">{error}</Alert>}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5" aria-busy={isLoading}>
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
                required
              />
            </div>

            <div>
              <label className="label" htmlFor="email">
                Whitman email
              </label>
              <div className="relative">
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                  className="input pr-11"
                  placeholder="you@whitman.edu"
                  aria-invalid={!!emailError}
                  aria-describedby={emailError ? 'email-error' : undefined}
                  required
                />
                {isValidEmail && (
                  <Check
                    className="animate-pop absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-600"
                    size={18}
                    aria-hidden="true"
                  />
                )}
              </div>
              {emailError && (
                <p id="email-error" className="field-error">
                  <AlertCircle size={14} aria-hidden="true" />
                  {emailError}
                </p>
              )}
            </div>

            <div>
              <label className="label" htmlFor="password">
                Password
              </label>
              <PasswordInput
                id="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                aria-invalid={!!passwordError}
                aria-describedby={passwordError ? 'password-error' : 'password-hint'}
                required
              />
              {passwordError ? (
                <p id="password-error" className="field-error">
                  <AlertCircle size={14} aria-hidden="true" />
                  {passwordError}
                </p>
              ) : (
                <p id="password-hint" className="hint">
                  At least 8 characters.
                </p>
              )}
            </div>

            <button type="submit" disabled={isLoading} data-loading={isLoading || undefined} className="btn-primary w-full">
              {isLoading ? (
                <>
                  <Spinner />
                  Creating account…
                </>
              ) : (
                'Create account'
              )}
            </button>
          </form>

          <p className="mt-8 text-center text-ink-soft">
            Already have an account?{' '}
            <Link to="/login" className="link">
              Sign in
            </Link>
          </p>
        </>
      ) : (
        <>
          <h1 className="text-heading">Check your email</h1>
          <p className="mt-1.5 text-ink-soft">
            We sent a 6-digit code to <strong className="font-semibold text-ink">{email}</strong>. Enter it to
            confirm your account.
          </p>

          {error && <Alert className="mt-6">{error}</Alert>}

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
                'Verify and continue'
              )}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
