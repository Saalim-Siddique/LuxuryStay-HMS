import { useEffect, useState } from 'react';
import Button from '../../components/common/Button';
import Card from '../../components/common/Card';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';

export const GuestProfileView = ({
  profile,
  loading,
  error,
  saving,
  onSaveProfile,
  onChangePassword,
  onRetry,
}) => {
  const [values, setValues] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    nationality: '',
    idType: '',
    idNumber: '',
  });
  const [pwValues, setPwValues] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [pwError, setPwError] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setValues({
      firstName: profile.firstName || '',
      lastName: profile.lastName || '',
      phone: profile.phone || '',
      nationality: profile.nationality || '',
      idType: profile.idType || '',
      idNumber: profile.idNumber || '',
    });
  }, [profile]);

  if (loading) {
    return (
      <Card>
        <LoadingSpinner size="md" showLabel label="Loading your profile…" />
      </Card>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  if (!profile) {
    return (
      <Card title="Personal details">
        <p className="text-muted mb-0">The signed-in guest profile could not be loaded.</p>
      </Card>
    );
  }

  const submitProfile = (event) => {
    event.preventDefault();
    onSaveProfile({
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      phone: values.phone.trim() || null,
      nationality: values.nationality.trim() || null,
      idType: values.idType || null,
      idNumber: values.idNumber.trim() || null,
    });
  };

  const submitPassword = async (event) => {
    event.preventDefault();
    setPwError('');
    if (!pwValues.currentPassword || !pwValues.newPassword) {
      setPwError('Enter your current password and a new password.');
      return;
    }
    if (
      pwValues.newPassword.length < 8 ||
      !/[A-Za-z]/.test(pwValues.newPassword) ||
      !/\d/.test(pwValues.newPassword)
    ) {
      setPwError('New password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (pwValues.newPassword !== pwValues.confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }

    setPwBusy(true);
    try {
      await onChangePassword(pwValues.currentPassword, pwValues.newPassword);
    } catch (err) {
      setPwError(err?.message || 'Unable to update password.');
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <>
      <Card
        title="Personal details"
        subtitle="Only the signed-in guest account can view and update these details."
      >
        <form className="portal-settings-form" onSubmit={submitProfile}>
          <label>
            First name
            <input
              value={values.firstName}
              onChange={(e) => setValues((v) => ({ ...v, firstName: e.target.value }))}
              required
            />
          </label>
          <label>
            Last name
            <input
              value={values.lastName}
              onChange={(e) => setValues((v) => ({ ...v, lastName: e.target.value }))}
              required
            />
          </label>
          <label>
            Email (account identifier)
            <input type="email" value={profile.email || ''} readOnly disabled />
          </label>
          <label>
            Phone
            <input
              type="tel"
              value={values.phone}
              onChange={(e) => setValues((v) => ({ ...v, phone: e.target.value }))}
            />
          </label>
          <label>
            Nationality
            <input
              type="text"
              value={values.nationality}
              onChange={(e) => setValues((v) => ({ ...v, nationality: e.target.value }))}
            />
          </label>
          <label>
            Identification document type
            <select
              value={values.idType}
              onChange={(e) => setValues((v) => ({ ...v, idType: e.target.value }))}
            >
              <option value="">Not specified</option>
              <option value="passport">Passport</option>
              <option value="driversLicense">Driver’s license</option>
              <option value="nationalId">National ID</option>
              <option value="other">Other government ID</option>
            </select>
          </label>
          <label>
            Document number
            <input
              type="text"
              value={values.idNumber}
              onChange={(e) => setValues((v) => ({ ...v, idNumber: e.target.value }))}
            />
          </label>
          <label>
            Loyalty points
            <input type="text" value={String(profile.loyaltyPoints ?? 0)} readOnly disabled />
          </label>
          <div className="portal-form-actions">
            <Button type="submit" loading={saving}>
              Save profile
            </Button>
          </div>
        </form>
      </Card>

      <Card
        title="Security & password"
        subtitle="Changing your password revokes all active sessions and asks you to sign in again."
      >
        <form className="portal-settings-form" onSubmit={submitPassword}>
          <label>
            Current password
            <input
              type="password"
              autoComplete="current-password"
              value={pwValues.currentPassword}
              onChange={(e) => setPwValues((v) => ({ ...v, currentPassword: e.target.value }))}
              required
            />
          </label>
          <label>
            New password
            <input
              type="password"
              autoComplete="new-password"
              value={pwValues.newPassword}
              onChange={(e) => setPwValues((v) => ({ ...v, newPassword: e.target.value }))}
              required
            />
          </label>
          <label>
            Confirm new password
            <input
              type="password"
              autoComplete="new-password"
              value={pwValues.confirmPassword}
              onChange={(e) => setPwValues((v) => ({ ...v, confirmPassword: e.target.value }))}
              required
            />
          </label>
          {pwError && (
            <p className="demo-register__error" role="alert" style={{ gridColumn: '1 / -1' }}>
              {pwError}
            </p>
          )}
          <div className="portal-form-actions">
            <Button type="submit" variant="outline" loading={pwBusy}>
              Update password
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
};
