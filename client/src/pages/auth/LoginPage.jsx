import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { ROLE_DEFAULT_PATH } from '../../utils/constants';
import Button from '../../components/common/Button';
import Input from '../../components/forms/Input';
import { STATIC_SITE_CONFIG } from '../../data/public/siteContent';
import { useBrand } from '../../context/BrandContext';

const LoginPage = () => {
  const { user, loading, login } = useAuth();
  const { brand } = useBrand();
  const authCopy = STATIC_SITE_CONFIG.pageCopy.authPages;
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('staff');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && user) {
    return <Navigate to={ROLE_DEFAULT_PATH[user.role] || '/dashboard'} replace />;
  }

  const resolveRedirectPath = (role) => {
    const defaultPath = ROLE_DEFAULT_PATH[role] || '/dashboard';
    const requestedPath = location.state?.from?.pathname;
    if (requestedPath && requestedPath.startsWith(defaultPath)) {
      return requestedPath;
    }
    return defaultPath;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;

    const trimmedIdentifier = identifier.trim();
    if (!trimmedIdentifier || !password) {
      setError('Enter your email or username and password.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const profile = await login(trimmedIdentifier, password, mode);
      toast.success(`Welcome, ${profile.fullName}`);
      navigate(resolveRedirectPath(profile.role), { replace: true });
    } catch (submitError) {
      const message = submitError?.message || 'Unable to sign in. Check your credentials.';
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const supportEmailDomain = String(brand?.supportEmail || 'hotel.com').split('@')[1] || 'hotel.com';
  return (
    <main className="demo-login">
      <div className="demo-login__brand">
        <span className="ls-eyebrow">{brand.brandName || authCopy.brandEyebrow || 'LuxuryStay Hospitality'}</span>
        <h1>{authCopy.loginHeadline || 'Welcome back to your stay.'}</h1>
        <p>{authCopy.loginSubtext || 'Sign in to manage your hotel operations or view your personal guest bookings.'}</p>
        <Link to="/" className="demo-login__back">← Return to the hotel collection</Link>
      </div>
      <div className="demo-login__panel">
        <span className="ls-eyebrow">
          {mode === 'guest' ? 'Guest Portal' : 'Operations workspace'}
        </span>
        <h2>Sign in to your portal</h2>
        <p className="text-muted">
          {mode === 'guest'
            ? 'Access your reservations, folios, service requests, and stay feedback.'
            : 'Authenticate with your staff email or username to access your assigned properties.'}
        </p>

        <div className="d-flex gap-2 mt-3" role="tablist" aria-label="Sign in account type">
          <Button
            type="button"
            variant={mode === 'staff' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => {
              setMode('staff');
              setError('');
            }}
            disabled={busy}
          >
            Staff &amp; Management
          </Button>
          <Button
            type="button"
            variant={mode === 'guest' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => {
              setMode('guest');
              setError('');
            }}
            disabled={busy}
          >
            Guest Portal
          </Button>
        </div>

        <form onSubmit={submit} className="demo-login__form" noValidate>
          <label htmlFor="login-identifier">Email or username</label>
          <input
            id="login-identifier"
            type="text"
            autoComplete="username"
            required
            disabled={busy || loading}
            placeholder={mode === 'guest' ? 'guest@example.com' : `staff@${supportEmailDomain}`}
            value={identifier}
            onChange={(event) => {
              setIdentifier(event.target.value);
              if (error) setError('');
            }}
          />
          <Input
            id="login-password"
            label="Password"
            type="password"
            placeholder="Enter your password"
            autoComplete="current-password"
            required
            disabled={busy || loading}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (error) setError('');
            }}
          />
          {error && <p className="demo-register__error" role="alert">{error}</p>}
          <Button type="submit" fullWidth loading={busy || loading}>
            {mode === 'guest' ? 'Sign in to Guest Portal' : 'Sign in to Workspace'}
          </Button>
        </form>

        <p className="demo-register__signin">
          New to {brand.brandName || 'LuxuryStay'}? <Link to="/register">Create a guest account</Link>
        </p>
        <p className="demo-login__notice" role="note">
          Sessions are secured with short-lived access tokens and httpOnly refresh cookies.
        </p>
      </div>
    </main>
  );
};

export default LoginPage;
