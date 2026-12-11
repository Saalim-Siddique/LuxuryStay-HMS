import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import Button from '../../components/common/Button';
import { useAuth } from '../../context/AuthContext';
import { ROLE_DEFAULT_PATH } from '../../utils/constants';
import { STATIC_SITE_CONFIG } from '../../data/public/siteContent';
import Input from '../../components/forms/Input';
import { useBrand } from '../../context/BrandContext';

const GuestRegistrationPage = () => {
  const { user, loading, registerGuest } = useAuth();
  const { brand } = useBrand();
  const authCopy = STATIC_SITE_CONFIG.pageCopy.authPages;
  const navigate = useNavigate();
  const [values, setValues] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!loading && user) {
    return <Navigate to={ROLE_DEFAULT_PATH[user.role] || '/dashboard'} replace />;
  }

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;

    const firstName = values.firstName.trim();
    const lastName = values.lastName.trim();
    const email = values.email.trim().toLowerCase();
    const phone = values.phone.trim();
    const password = values.password;

    if (!firstName || !lastName || !email || !password) {
      setError('Enter your first name, last name, email address, and password.');
      return;
    }

    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('Password must be at least 8 characters and include at least one letter and one number.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const profile = await registerGuest({
        firstName,
        lastName,
        email,
        password,
        ...(phone ? { phone } : {}),
      });
      toast.success(`Welcome to ${brand.brandName || 'LuxuryStay'}, ${profile.firstName || firstName}.`);
      navigate(ROLE_DEFAULT_PATH[profile.role] || '/guest', { replace: true });
    } catch (submitError) {
      const message = submitError?.message || 'Unable to create your guest account.';
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="demo-login">
      <div className="demo-login__brand">
        <span className="ls-eyebrow">{brand.brandName || authCopy.brandEyebrow || 'LuxuryStay Hospitality'}</span>
        <h1>{authCopy.registerHeadline || 'A simpler way to manage your stay.'}</h1>
        <p>{authCopy.registerSubtext || 'Create your guest account to view bookings, invoices, service requests, and reviews.'}</p>
        <Link to="/" className="demo-login__back">← Return to the hotel collection</Link>
      </div>
      <div className="demo-login__panel">
        <span className="ls-eyebrow">Guest workspace</span>
        <h2>Create a guest account</h2>
        <p className="text-muted">Register with your details to access your personal {brand.brandName || 'LuxuryStay'} guest portal.</p>
        <form onSubmit={submit} className="demo-login__form" noValidate>
          <label htmlFor="register-first-name">First name</label>
          <input
            id="register-first-name"
            type="text"
            autoComplete="given-name"
            required
            disabled={busy}
            value={values.firstName}
            onChange={(event) => setValues({ ...values, firstName: event.target.value })}
          />
          <label htmlFor="register-last-name">Last name</label>
          <input
            id="register-last-name"
            type="text"
            autoComplete="family-name"
            required
            disabled={busy}
            value={values.lastName}
            onChange={(event) => setValues({ ...values, lastName: event.target.value })}
          />
          <label htmlFor="register-email">Email address</label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            required
            disabled={busy}
            value={values.email}
            onChange={(event) => setValues({ ...values, email: event.target.value })}
          />
          <label htmlFor="register-phone">Telephone (optional)</label>
          <input
            id="register-phone"
            type="tel"
            autoComplete="tel"
            disabled={busy}
            value={values.phone}
            onChange={(event) => setValues({ ...values, phone: event.target.value })}
          />
          <Input
            id="register-password"
            label="Password"
            type="password"
            autoComplete="new-password"
            required
            disabled={busy}
            placeholder="Enter your password"
            value={values.password}
            onChange={(event) => setValues({ ...values, password: event.target.value })}
          />
          {error && <p className="demo-register__error" role="alert">{error}</p>}
          <Button type="submit" fullWidth loading={busy}>Create guest account</Button>
        </form>
        <p className="demo-login__notice" role="note">
          Your credentials are encrypted and used to protect your personal reservations and folios.
        </p>
        <p className="demo-register__signin">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </main>
  );
};

export default GuestRegistrationPage;
