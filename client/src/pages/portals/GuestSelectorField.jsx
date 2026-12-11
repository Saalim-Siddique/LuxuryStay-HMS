import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FiCheck, FiUserPlus } from 'react-icons/fi';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import Input from '../../components/forms/Input';
import SearchInput from '../../components/forms/SearchInput';
import { guestService } from '../../services';

/**
 * GuestSelectorField – Global searchable guest selector + inline "Add New Guest"
 * onboarding panel for staff Reservations and Walk-In Check-In workflows.
 */
const GuestSelectorField = ({
  hotelId = '',
  value = '',
  initialGuests = [],
  onSelectGuest,
  onGuestCreated,
  disabled = false,
  required = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [searchState, setSearchState] = useState({ query: '', items: null, error: '' });
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');
  const [newGuest, setNewGuest] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    nationality: '',
    idType: '',
    idNumber: '',
  });

  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (!trimmed) return undefined;

    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await guestService.search(trimmed, { limit: 30 });
        if (active) {
          setSearchState({ query: trimmed, items: res.items || [], error: '' });
        }
      } catch (err) {
        if (active) {
          setSearchState({
            query: trimmed,
            items: [],
            error: err?.message || 'Unable to search guests.',
          });
        }
      } finally {
        if (active) setSearching(false);
      }
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchTerm]);

  const trimmedSearch = searchTerm.trim();
  const results =
    trimmedSearch && searchState.query === trimmedSearch && Array.isArray(searchState.items)
      ? searchState.items
      : initialGuests;
  const searchError = trimmedSearch && searchState.query === trimmedSearch ? searchState.error : '';

  const selectedGuest =
    results.find((g) => String(g.id || g._id) === String(value)) ||
    initialGuests.find((g) => String(g.id || g._id) === String(value)) ||
    null;

  const handleChoose = (guest) => {
    const id = guest.id || guest._id;
    onSelectGuest(id, guest);
    setDropdownOpen(false);
    setCreateOpen(false);
  };

  const handleCreateNewGuest = async () => {
    setCreateError('');
    const firstName = newGuest.firstName.trim();
    const lastName = newGuest.lastName.trim();
    const email = newGuest.email.trim().toLowerCase();
    const phone = newGuest.phone.trim();
    const password = newGuest.password;

    if (!firstName || !lastName) {
      return setCreateError('First name and last name are required.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return setCreateError('Enter a valid guest email address.');
    }
    if (!phone) {
      return setCreateError('Phone number is required for guest registration.');
    }
    if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return setCreateError(
        'Initial Guest Portal password must be at least 8 characters with a letter and a number.'
      );
    }

    setCreateBusy(true);
    try {
      const created = await guestService.create({
        firstName,
        lastName,
        email,
        phone,
        password,
        ...(hotelId ? { hotelId } : {}),
        ...(newGuest.nationality.trim() ? { nationality: newGuest.nationality.trim() } : {}),
        ...(newGuest.idType ? { idType: newGuest.idType } : {}),
        ...(newGuest.idNumber.trim() ? { idNumber: newGuest.idNumber.trim() } : {}),
      });

      const createdId = created?.id || created?._id;
      if (createdId) {
        onGuestCreated?.(created);
        onSelectGuest(createdId, created);
      }

      if (created?.onboardingStatus === 'reused_existing') {
        toast.success(
          'Existing guest profile with active portal account selected (existing password preserved).'
        );
      } else if (created?.onboardingStatus === 'linked_existing_guest') {
        toast.success('Existing guest profile linked to a new Guest Portal account and selected.');
      } else {
        toast.success('Guest profile and Guest Portal account created and selected.');
      }

      setCreateOpen(false);
      setDropdownOpen(false);
      setSearchTerm('');
      setNewGuest({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        password: '',
        nationality: '',
        idType: '',
        idNumber: '',
      });
    } catch (err) {
      setCreateError(err?.message || 'Unable to register guest and create portal account.');
    } finally {
      setCreateBusy(false);
    }
  };

  return (
    <div className="ls-guest-selector">
      {selectedGuest && !dropdownOpen ? (
        <div className="ls-guest-selector__selected">
          <div className="min-w-0">
            <div className="d-flex flex-wrap align-items-center gap-2">
              <strong style={{ color: 'var(--color-navy)' }}>
                {selectedGuest.fullName || `${selectedGuest.firstName} ${selectedGuest.lastName}`}
              </strong>
              <Badge
                status={selectedGuest.hasPortalAccess ? 'active' : 'inactive'}
                label={selectedGuest.hasPortalAccess ? 'Portal Account' : 'No Portal Account'}
                size="sm"
              />
            </div>
            <div className="portal-muted">
              {selectedGuest.email}
              {selectedGuest.phone ? ` · ${selectedGuest.phone}` : ''}
              {selectedGuest.associatedHotels?.length > 0
                ? ` · Visited: ${selectedGuest.associatedHotels.map((h) => h.name).join(', ')}`
                : ''}
            </div>
          </div>
          <div className="d-flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => setDropdownOpen(true)}
            >
              Change guest
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => setCreateOpen((open) => !open)}
            >
              <FiUserPlus size={14} aria-hidden="true" />
              <span>Add new guest</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="ls-guest-selector__picker">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <div style={{ flex: '1 1 240px' }}>
              <SearchInput
                ariaLabel="Search all registered guests"
                placeholder="Search any guest by name, email, or phone…"
                value={searchTerm}
                loading={searching}
                disabled={disabled}
                onFocus={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setDropdownOpen(true);
                }}
                onClear={() => {
                  setSearchTerm('');
                  setSearchState({ query: '', items: null, error: '' });
                }}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => setCreateOpen((open) => !open)}
            >
              <FiUserPlus size={14} aria-hidden="true" />
              <span>{createOpen ? 'Close new guest form' : 'Add New Guest'}</span>
            </Button>
          </div>

          {required && !value && (
            <input
              tabIndex={-1}
              aria-hidden="true"
              required
              value={value}
              onChange={() => {}}
              style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: 1, height: 1 }}
            />
          )}

          {searchError && (
            <p className="demo-register__error mb-0" role="alert">
              {searchError}
            </p>
          )}

          {(dropdownOpen || !value) && !createOpen && (
            <div className="ls-guest-selector__list" role="listbox" aria-label="Registered guests">
              {results.length === 0 ? (
                <div className="ls-guest-selector__empty">
                  <span>{searching ? 'Searching guests…' : 'No matching guest found across registered properties.'}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCreateOpen(true);
                      if (searchTerm.includes('@')) {
                        setNewGuest((prev) => ({ ...prev, email: searchTerm.trim() }));
                      }
                    }}
                  >
                    <FiUserPlus size={14} aria-hidden="true" />
                    <span>Add New Guest</span>
                  </Button>
                </div>
              ) : (
                results.slice(0, 25).map((g) => {
                  const id = g.id || g._id;
                  const isSelected = String(id) === String(value);
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      key={id}
                      className={`ls-guest-selector__option${isSelected ? ' is-selected' : ''}`}
                      onClick={() => handleChoose(g)}
                    >
                      <div className="min-w-0">
                        <div className="d-flex flex-wrap align-items-center gap-2">
                          <strong>{g.fullName || `${g.firstName} ${g.lastName}`}</strong>
                          <Badge
                            status={g.hasPortalAccess ? 'active' : 'inactive'}
                            label={g.hasPortalAccess ? 'Portal Account' : 'No Portal Account'}
                            size="sm"
                          />
                        </div>
                        <small className="portal-muted d-block">
                          {g.email}
                          {g.phone ? ` · ${g.phone}` : ''}
                          {g.associatedHotels?.length > 0
                            ? ` · ${g.associatedHotels.map((h) => h.name).join(', ')}`
                            : ''}
                        </small>
                      </div>
                      {isSelected && <FiCheck size={15} aria-hidden="true" />}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {createOpen && (
        <div className="ls-guest-selector__create" role="region" aria-label="Add new guest and portal account">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
            <div>
              <strong style={{ color: 'var(--color-navy)', fontSize: 'var(--text-sm)' }}>
                Register New Guest &amp; Guest Portal Account
              </strong>
              <div className="portal-muted">
                Creates the guest profile and linked portal login, or safely links an existing legacy profile without duplicating records.
              </div>
            </div>
          </div>

          <div className="portal-form-grid">
            <label>
              First name *
              <input
                type="text"
                placeholder="First name"
                value={newGuest.firstName}
                onChange={(e) => setNewGuest((g) => ({ ...g, firstName: e.target.value }))}
              />
            </label>
            <label>
              Last name *
              <input
                type="text"
                placeholder="Last name"
                value={newGuest.lastName}
                onChange={(e) => setNewGuest((g) => ({ ...g, lastName: e.target.value }))}
              />
            </label>
            <label>
              Email address *
              <input
                type="email"
                placeholder="guest@example.com"
                value={newGuest.email}
                onChange={(e) => setNewGuest((g) => ({ ...g, email: e.target.value }))}
              />
            </label>
            <label>
              Phone number *
              <input
                type="tel"
                placeholder="+92 300 0000000"
                value={newGuest.phone}
                onChange={(e) => setNewGuest((g) => ({ ...g, phone: e.target.value }))}
              />
            </label>
            <Input
              label="Initial Guest Portal password *"
              type="password"
              placeholder="Min. 8 chars (letter + number)"
              autoComplete="new-password"
              value={newGuest.password}
              onChange={(e) => setNewGuest((g) => ({ ...g, password: e.target.value }))}
            />
            <label>
              Nationality
              <input
                type="text"
                placeholder="Optional"
                value={newGuest.nationality}
                onChange={(e) => setNewGuest((g) => ({ ...g, nationality: e.target.value }))}
              />
            </label>
            <label>
              ID type
              <select
                value={newGuest.idType}
                onChange={(e) => setNewGuest((g) => ({ ...g, idType: e.target.value }))}
              >
                <option value="">Select ID type…</option>
                <option value="passport">Passport</option>
                <option value="driversLicense">Driver’s license</option>
                <option value="nationalId">National ID</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>
              ID number
              <input
                type="text"
                placeholder="Optional"
                value={newGuest.idNumber}
                onChange={(e) => setNewGuest((g) => ({ ...g, idNumber: e.target.value }))}
              />
            </label>
          </div>

          {createError && (
            <p className="demo-register__error mt-2 mb-0" role="alert">
              {createError}
            </p>
          )}

          <div className="portal-form-actions mt-2">
            <Button
              type="button"
              size="sm"
              loading={createBusy}
              onClick={handleCreateNewGuest}
            >
              Create Guest &amp; Select
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={createBusy}
              onClick={() => {
                setCreateOpen(false);
                setCreateError('');
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default GuestSelectorField;
