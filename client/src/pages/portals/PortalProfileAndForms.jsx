import { useEffect, useState } from 'react';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import Card from '../../components/common/Card';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import Input from '../../components/forms/Input';
import ImageUploadField from '../../components/forms/ImageUploadField';

const PasswordChangeCard = ({ onChangePassword }) => {
  const [pwValues, setPwValues] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [pwError, setPwError] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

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
    <Card
      title="Security & password"
      subtitle="Changing your password revokes all active sessions and asks you to sign in again."
    >
      <form className="portal-settings-form" onSubmit={submitPassword}>
        <Input
          label="Current password"
          type="password"
          placeholder="Enter your current password"
          autoComplete="current-password"
          value={pwValues.currentPassword}
          onChange={(e) => setPwValues((v) => ({ ...v, currentPassword: e.target.value }))}
          required
        />
        <Input
          label="New password"
          type="password"
          placeholder="Enter your new password"
          autoComplete="new-password"
          value={pwValues.newPassword}
          onChange={(e) => setPwValues((v) => ({ ...v, newPassword: e.target.value }))}
          required
        />
        <Input
          label="Confirm new password"
          type="password"
          placeholder="Confirm your new password"
          autoComplete="new-password"
          value={pwValues.confirmPassword}
          onChange={(e) => setPwValues((v) => ({ ...v, confirmPassword: e.target.value }))}
          required
        />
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
  );
};

export const StaffProfileView = ({
  profile,
  loading,
  error,
  saving,
  onSaveProfile,
  onUploadAvatar,
  onRemoveAvatar,
  onChangePassword,
  onRetry,
}) => {
  const [values, setValues] = useState({ fullName: '', phone: '' });
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarBusy, setAvatarBusy] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setValues({
      fullName: profile.fullName || '',
      phone: profile.phone || '',
    });
  }, [profile]);

  if (loading) {
    return (
      <Card>
        <LoadingSpinner size="md" showLabel label="Loading staff profile…" />
      </Card>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  if (!profile) {
    return (
      <Card title="Staff profile">
        <p className="text-muted mb-0">Your staff profile could not be loaded.</p>
      </Card>
    );
  }

  const assignedHotelsLabel =
    Array.isArray(profile.hotels) && profile.hotels.length > 0
      ? profile.hotels.map((h) => h.name).filter(Boolean).join(', ')
      : profile.role === 'superAdmin'
        ? 'All properties (Global access)'
        : 'None assigned';

  const submitProfile = (event) => {
    event.preventDefault();
    onSaveProfile({
      fullName: values.fullName.trim(),
      phone: values.phone.trim() || null,
    });
  };

  const handleUploadSelectedAvatar = async () => {
    if (!avatarFile || avatarBusy) return;
    setAvatarBusy(true);
    try {
      await onUploadAvatar(avatarFile);
      setAvatarFile(null);
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (avatarBusy) return;
    setAvatarBusy(true);
    try {
      await onRemoveAvatar();
      setAvatarFile(null);
    } finally {
      setAvatarBusy(false);
    }
  };

  return (
    <>
      <Card
        title="Staff account summary"
        subtitle="Authenticated account, role assignment, and property access."
      >
        <div className="d-flex flex-wrap align-items-center gap-4 mb-4">
          {profile.avatar ? (
            <img
              src={profile.avatar}
              alt={`${profile.fullName} profile photograph`}
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                objectFit: 'cover',
                border: '2px solid var(--color-gold)',
              }}
            />
          ) : (
            <div
              className="portal-profile__avatar"
              style={{ width: 72, height: 72, fontSize: '1.25rem' }}
              aria-hidden="true"
            >
              {profile.avatarInitials || 'S'}
            </div>
          )}

          <div className="min-w-0">
            <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
              <h3 className="mb-0" style={{ color: 'var(--color-navy)', fontSize: '1.25rem' }}>
                {profile.fullName || '—'}
              </h3>
              <Badge status={profile.isActive === false ? 'inactive' : 'active'} size="sm" />
            </div>
            <div className="portal-muted">
              {profile.roleLabel || profile.role}
              {profile.permissionGroupLabels?.length > 0
                ? ` · ${profile.permissionGroupLabels.join(', ')}`
                : ''}
            </div>
          </div>
        </div>

        <div className="portal-form-grid mb-3">
          <div>
            <strong>Email address</strong>
            <div>{profile.email || '—'}</div>
          </div>
          <div>
            <strong>Phone number</strong>
            <div>{profile.phone || 'Not provided'}</div>
          </div>
          {profile.username && (
            <div>
              <strong>Username</strong>
              <div>{profile.username}</div>
            </div>
          )}
          <div>
            <strong>Role / Designation</strong>
            <div>{profile.roleLabel || profile.role}</div>
          </div>
          <div>
            <strong>Assigned hotel</strong>
            <div>{assignedHotelsLabel}</div>
          </div>
          <div>
            <strong>Account status</strong>
            <div>{profile.isActive === false ? 'Inactive' : 'Active'}</div>
          </div>
          <div>
            <strong>Joining date</strong>
            <div>{profile.createdAt ? new Date(profile.createdAt).toLocaleDateString() : 'Not available'}</div>
          </div>
          <div>
            <strong>Last login</strong>
            <div>{profile.lastLogin ? new Date(profile.lastLogin).toLocaleString() : 'Not recorded'}</div>
          </div>
        </div>
      </Card>

      <Card
        title="Profile photograph"
        subtitle="Upload or remove your staff profile photograph."
      >
        <div className="d-flex flex-column gap-3">
          <ImageUploadField
            multiple={false}
            existingUrl={profile.avatar || null}
            selectedFiles={avatarFile}
            onChangeFiles={setAvatarFile}
            onToggleRemoveExisting={profile.avatar ? (remove) => { if (remove) handleRemoveAvatar(); } : null}
            busy={avatarBusy || saving}
            emptyLabel="No profile photograph uploaded."
          />
          {avatarFile && (
            <div>
              <Button type="button" size="sm" loading={avatarBusy} onClick={handleUploadSelectedAvatar}>
                Save profile photograph
              </Button>
            </div>
          )}
        </div>
      </Card>

      <Card
        title="Edit personal details"
        subtitle="Update your name and contact phone. Role, permissions, and assigned hotel remain managed by administrators."
      >
        <form className="portal-settings-form" onSubmit={submitProfile}>
          <label>
            Full name *
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={values.fullName}
              onChange={(e) => setValues((v) => ({ ...v, fullName: e.target.value }))}
            />
          </label>
          <label>
            Phone number
            <input
              type="tel"
              maxLength={30}
              placeholder="Enter phone number"
              value={values.phone}
              onChange={(e) => setValues((v) => ({ ...v, phone: e.target.value }))}
            />
          </label>
          <label>
            Email (read-only)
            <input type="email" value={profile.email || ''} readOnly disabled />
          </label>
          <label>
            Assigned hotel (read-only)
            <input type="text" value={assignedHotelsLabel} readOnly disabled />
          </label>
          <div className="portal-form-actions">
            <Button type="submit" loading={saving}>
              Save profile changes
            </Button>
          </div>
        </form>
      </Card>

      <PasswordChangeCard onChangePassword={onChangePassword} />
    </>
  );
};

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
          <div className="portal-form-actions">
            <Button type="submit" loading={saving}>
              Save profile
            </Button>
          </div>
        </form>
      </Card>

      <PasswordChangeCard onChangePassword={onChangePassword} />
    </>
  );
};
