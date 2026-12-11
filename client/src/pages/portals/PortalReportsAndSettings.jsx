import Button from '../../components/common/Button';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Table from '../../components/tables/Table';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import { PERMISSION_GROUP_LIST, PERMISSION_GROUP_LABELS, ROLES } from '../../utils/constants';
import { cleanLabel, formatMoney } from './portalConfig';
import PricingPolicyEditor from './PricingPolicyEditor';
import { mergePolicyDefaults } from '../../utils/pricingPolicy';

export const PortalReportsView = ({
  role,
  hotels = [],
  currentHotel,
  dateRange,
  setDateRange,
  reportHotelId,
  setReportHotelId,
  validDateRange,
  occupancyReport,
  revenueReport,
  bookingReport,
  housekeepingReport,
  maintenanceReport,
  loading,
  error,
  onRetry,
  onExportCsv,
}) => {
  if (loading) {
    return (
      <Card>
        <LoadingSpinner size="md" showLabel label="Generating live reports…" />
      </Card>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  const currency =
    role === ROLES.SUPER_ADMIN && reportHotelId === 'all'
      ? 'PKR'
      : (hotels.find((h) => (h.id || h._id) === reportHotelId)?.currency ||
        currentHotel?.currency ||
        'PKR');

  const summary = revenueReport?.summary || {};
  const occSummary = occupancyReport?.summary || {};
  const bookingSummary = bookingReport?.summary || {};
  const series = revenueReport?.series || [];
  const maxRevenue = Math.max(1, ...series.map((s) => Number(s.billedRevenue || 0)));

  const hotelRows = (occupancyReport?.byHotel || []).map((row) => {
    const revRow = (revenueReport?.byHotel || []).find((r) => r.hotelId === row.hotelId);
    return {
      ...row,
      _id: row.hotelId,
      occupancyLabel: `${row.occupancyRate ?? 0}%`,
      currentOccupancyLabel: `${row.currentOccupancyRate ?? 0}%`,
      billedRevenueLabel: formatMoney(revRow?.billedRevenue ?? 0, row.currency || currency),
      netPaymentsLabel: formatMoney(revRow?.netPaymentsReceived ?? 0, row.currency || currency),
      outstandingLabel: formatMoney(revRow?.outstandingBalance ?? 0, row.currency || currency),
    };
  });

  return (
    <>
      <div className="portal-date-filters" aria-label="Report filters">
        <label>
          From
          <input
            type="date"
            aria-label="Filter start date"
            value={dateRange.from}
            max={dateRange.to || undefined}
            onChange={(e) => setDateRange((r) => ({ ...r, from: e.target.value }))}
          />
        </label>
        <label>
          To
          <input
            type="date"
            aria-label="Filter end date"
            value={dateRange.to}
            min={dateRange.from || undefined}
            onChange={(e) => setDateRange((r) => ({ ...r, to: e.target.value }))}
          />
        </label>
        {role === ROLES.SUPER_ADMIN && (
          <label>
            Property
            <select
              aria-label="Filter reports by property"
              value={reportHotelId}
              onChange={(e) => setReportHotelId(e.target.value)}
            >
              <option value="all">All properties</option>
              {hotels.map((hotel) => (
                <option value={hotel.id || hotel._id} key={hotel.id || hotel._id}>
                  {hotel.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {!validDateRange && (
          <span role="alert" className="portal-filter-error">
            Choose both dates, with the start on or before the end date.
          </span>
        )}
      </div>

      <div className="portal-stats">
        <article className="portal-stat">
          <span>Period occupancy</span>
          <strong>{occSummary.occupancyRate ?? 0}%</strong>
        </article>
        <article className="portal-stat">
          <span>Bookings in period</span>
          <strong>{bookingSummary.totalBookings ?? 0}</strong>
        </article>
        <article className="portal-stat">
          <span>Billed revenue</span>
          <strong>{formatMoney(summary.billedRevenue ?? 0, currency)}</strong>
        </article>
        <article className="portal-stat">
          <span>Net payments received</span>
          <strong>{formatMoney(summary.netPaymentsReceived ?? 0, currency)}</strong>
        </article>
      </div>

      <div className="portal-report-actions">
        <p className="portal-help">
          Aggregated live from non-void invoices, completed payments, refunds, and active room nights.
        </p>
        <Button variant="outline" onClick={() => onExportCsv(hotelRows)}>
          Download CSV
        </Button>
      </div>

      <Card title="Revenue series" subtitle="Billed folio totals grouped by month">
        {series.length > 0 ? (
          <div className="portal-chart" aria-label="Monthly revenue chart">
            {series.map((point) => (
              <div className="portal-chart__item" key={point.period}>
                <span>{point.period}</span>
                <div className="portal-chart__track">
                  <div
                    className="portal-chart__bar"
                    style={{
                      width: `${Math.max(4, (Number(point.billedRevenue || 0) / maxRevenue) * 100)}%`,
                    }}
                  />
                </div>
                <strong>{formatMoney(point.billedRevenue, currency)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted mb-0">No non-void invoices fall within this date range.</p>
        )}
      </Card>

      <Card
        title="Property performance"
        subtitle="Occupancy, ADR, billed revenue, collected payments, and balances"
      >
        <Table
          data={hotelRows}
          columns={[
            { key: 'name', label: 'Property' },
            { key: 'city', label: 'City' },
            { key: 'activeRoomsCount', label: 'Rooms' },
            { key: 'occupancyLabel', label: 'Period occupancy' },
            { key: 'billedRevenueLabel', label: 'Billed revenue' },
            { key: 'netPaymentsLabel', label: 'Net payments' },
            { key: 'outstandingLabel', label: 'Outstanding' },
          ]}
          emptyTitle="No property metrics"
          emptyMessage="No properties match the selected report filters."
        />
      </Card>

      {(housekeepingReport?.items?.length > 0 || maintenanceReport?.items?.length > 0) && (
        <div className="portal-overview-grid">
          <Card title="Housekeeping performance" subtitle="Task completion and verification by staff">
            <Table
              data={housekeepingReport?.items || []}
              rowKey="staffId"
              columns={[
                { key: 'fullName', label: 'Staff member' },
                { key: 'totalTasks', label: 'Total' },
                { key: 'completedTasks', label: 'Completed' },
                { key: 'verifiedTasks', label: 'Verified' },
                { key: 'completionRate', label: 'Rate', render: (v) => `${v ?? 0}%` },
              ]}
              emptyTitle="No housekeeping activity"
              emptyMessage="No housekeeping tasks in the selected period."
            />
          </Card>

          <Card title="Maintenance backlog" subtitle="Tickets opened or updated in this period">
            <Table
              data={maintenanceReport?.items || []}
              rowKey="id"
              columns={[
                { key: 'ticketNumber', label: 'Ticket' },
                { key: 'issue', label: 'Issue' },
                { key: 'priority', label: 'Priority', render: (v) => <Badge status={v} size="sm" /> },
                { key: 'status', label: 'Status', render: (v) => <Badge status={v} size="sm" /> },
              ]}
              emptyTitle="No maintenance tickets"
              emptyMessage="No maintenance tickets in the selected period."
            />
          </Card>
        </div>
      )}
    </>
  );
};

export const PortalPermissionsView = ({
  staff = [],
  rolesMeta = [],
  currentUserId,
  loading,
  error,
  busyId,
  onRetry,
  onRoleChange,
  onPermissionGroupsChange,
}) => {
  if (loading) {
    return (
      <Card>
        <LoadingSpinner size="md" showLabel label="Loading staff permissions…" />
      </Card>
    );
  }
  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  const manageableStaff = staff.filter((p) => p.role !== ROLES.SUPER_ADMIN);
  const metaList = Array.isArray(rolesMeta) ? rolesMeta : rolesMeta?.roles || [];
  const assignableRoles = metaList.filter((r) => r.role !== ROLES.SUPER_ADMIN);

  return (
    <Card
      title="Staff Permission Groups"
      subtitle="Assign one or more permission groups (Front Desk, Housekeeping, Operations) to each staff member."
    >
      <div className="portal-permissions">
        <div
          className="portal-permissions__head"
          style={{ gridTemplateColumns: `minmax(180px,1.5fr) 150px repeat(${PERMISSION_GROUP_LIST.length}, minmax(100px,1fr))` }}
        >
          <span>Staff Member</span>
          <span>Role</span>
          {PERMISSION_GROUP_LIST.map((grp) => (
            <span key={grp}>{PERMISSION_GROUP_LABELS[grp]}</span>
          ))}
        </div>
        {manageableStaff.map((person) => {
          const personId = person.id || person._id;
          const isSelf = String(personId) === String(currentUserId);
          const isAdmin = person.role === ROLES.HOTEL_ADMIN;
          const groups = Array.isArray(person.permissionGroups) ? person.permissionGroups : [];

          return (
            <div
              className="portal-permissions__row"
              key={personId}
              style={{ gridTemplateColumns: `minmax(180px,1.5fr) 150px repeat(${PERMISSION_GROUP_LIST.length}, minmax(100px,1fr))` }}
            >
              <strong>
                {person.fullName}
                <small>{person.email}</small>
              </strong>
              <div>
                <select
                  aria-label={`Role for ${person.fullName}`}
                  disabled={isSelf || busyId === personId}
                  value={person.role}
                  onChange={(e) => onRoleChange(person, e.target.value)}
                >
                  {assignableRoles.length > 0
                    ? assignableRoles.map((r) => (
                        <option key={r.role} value={r.role}>
                          {r.label}
                        </option>
                      ))
                    : [ROLES.HOTEL_ADMIN, ROLES.STAFF].map((r) => (
                        <option key={r} value={r}>
                          {cleanLabel(r)}
                        </option>
                      ))}
                </select>
              </div>
              {PERMISSION_GROUP_LIST.map((grp) => {
                const checked = isAdmin || groups.includes(grp);
                const disabled = isSelf || isAdmin || busyId === personId || !onPermissionGroupsChange;
                return (
                  <label className="portal-permission-toggle" key={grp}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={(e) => {
                        const nextGroups = e.target.checked
                          ? [...new Set([...groups, grp])]
                          : groups.filter((g) => g !== grp);
                        onPermissionGroupsChange?.(person, nextGroups);
                      }}
                      aria-label={`${PERMISSION_GROUP_LABELS[grp]} permission for ${person.fullName}`}
                    />
                    {isAdmin ? 'Full Access' : checked ? 'Allowed' : '—'}
                  </label>
                );
              })}
            </div>
          );
        })}
        {!manageableStaff.length && (
          <p className="text-muted p-3 mb-0">No staff accounts found for this property.</p>
        )}
      </div>
      <p className="portal-help mb-0 mt-3">
        Changes take effect immediately across all server APIs and portal navigation.
      </p>
    </Card>
  );
};

export const PortalSettingsView = ({
  role,
  hotel,
  settings,
  systemHealth,
  loading,
  error,
  saving,
  savedFlag,
  onChange,
  onSave,
  onRetry,
}) => {
  if (loading) {
    return (
      <Card>
        <LoadingSpinner size="md" showLabel label="Loading settings…" />
      </Card>
    );
  }
  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  const values = settings || {};

  if (role === ROLES.SUPER_ADMIN) {
    const defaultPolicy = mergePolicyDefaults(values.defaultPricingPolicy);
    return (
      <>
        <Card title="Platform defaults" subtitle={`Persisted global brand & operational defaults across ${values.brandName || 'LuxuryStay Hospitality'}.`}>
          <form className="portal-settings-form portal-settings-form--wide" onSubmit={onSave}>
            <label>
              Brand name
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="Enter brand name"
                value={values.brandName ?? ''}
                onChange={(e) => onChange('brandName', e.target.value)}
              />
            </label>
            <label>
              Brand email address
              <input
                type="email"
                required
                placeholder="Enter brand email"
                value={values.supportEmail ?? ''}
                onChange={(e) => onChange('supportEmail', e.target.value)}
              />
            </label>
            <label>
              Contact phone number
              <input
                type="tel"
                maxLength={30}
                placeholder="e.g. +92 51 111 589 879"
                value={values.supportPhone ?? ''}
                onChange={(e) => onChange('supportPhone', e.target.value)}
              />
            </label>
            <label>
              Street address
              <input
                type="text"
                maxLength={200}
                placeholder="Street address & building"
                value={values.supportAddress?.street ?? ''}
                onChange={(e) => onChange('supportAddress', {
                  ...(values.supportAddress || {}),
                  street: e.target.value,
                })}
              />
            </label>
            <label>
              City
              <input
                type="text"
                maxLength={100}
                placeholder="City"
                value={values.supportAddress?.city ?? ''}
                onChange={(e) => onChange('supportAddress', {
                  ...(values.supportAddress || {}),
                  city: e.target.value,
                })}
              />
            </label>
            <label>
              State / Province
              <input
                type="text"
                maxLength={100}
                placeholder="State or province"
                value={values.supportAddress?.state ?? ''}
                onChange={(e) => onChange('supportAddress', {
                  ...(values.supportAddress || {}),
                  state: e.target.value,
                })}
              />
            </label>
            <label>
              Postal code
              <input
                type="text"
                maxLength={20}
                placeholder="Postal code"
                value={values.supportAddress?.postalCode ?? ''}
                onChange={(e) => onChange('supportAddress', {
                  ...(values.supportAddress || {}),
                  postalCode: e.target.value,
                })}
              />
            </label>
            <label>
              Country
              <input
                type="text"
                maxLength={100}
                placeholder="Country"
                value={values.supportAddress?.country ?? ''}
                onChange={(e) => onChange('supportAddress', {
                  ...(values.supportAddress || {}),
                  country: e.target.value,
                })}
              />
            </label>
            <label>
              Default currency
              <input
                type="text"
                maxLength={3}
                value={values.defaultCurrency ?? 'PKR'}
                onChange={(e) => onChange('defaultCurrency', e.target.value.toUpperCase())}
              />
            </label>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={values.allowGuestSelfRegistration ?? true}
                onChange={(e) => onChange('allowGuestSelfRegistration', e.target.checked)}
              />
              Allow guest self-registration
            </label>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={values.emailNotifications ?? true}
                onChange={(e) => onChange('emailNotifications', e.target.checked)}
              />
              Email notifications enabled
            </label>

            <div className="portal-settings-full">
              <PricingPolicyEditor
                policy={defaultPolicy}
                currency={values.defaultCurrency || 'PKR'}
                title="System-Wide Default Pricing & Tax Policy"
                subtitle="Default tax, fee, cancellation, and calculation rules inherited by properties without custom overrides."
                onChange={(nextPolicy) => {
                  onChange('defaultPricingPolicy', nextPolicy);
                  onChange(
                    'defaultTaxRate',
                    nextPolicy.standardTax.enabled ? nextPolicy.standardTax.rate : 0
                  );
                  onChange('defaultServiceChargeRate', nextPolicy.serviceCharge.rate);
                  onChange(
                    'defaultCancellationWindowHours',
                    nextPolicy.cancellationFee.freeCancellationHours
                  );
                  onChange('defaultCancellationFeePercent', nextPolicy.cancellationFee.percentage);
                }}
              />
            </div>

            <div className="portal-form-actions">
              <Button type="submit" loading={saving}>
                Save system settings
              </Button>
              {savedFlag && <span role="status">Saved</span>}
            </div>
          </form>
        </Card>

        {systemHealth && (
          <Card title="System health diagnostics" subtitle="Live backend runtime and database status">
            <div className="portal-glance">
              <span>
                <strong>{cleanLabel(systemHealth.status)}</strong> overall status
              </span>
              <span>
                <strong>{cleanLabel(systemHealth.database?.state)}</strong> MongoDB state
              </span>
              <span>
                <strong>{systemHealth.runtime?.uptimeSeconds ?? 0}s</strong> uptime
              </span>
              <span>
                <strong>{systemHealth.runtime?.memoryMB?.heapUsed ?? 0} MB</strong> heap used
              </span>
              <span>
                <strong>{systemHealth.collectionCounts?.hotels ?? 0}</strong> hotels
              </span>
              <span>
                <strong>{systemHealth.collectionCounts?.bookings ?? 0}</strong> bookings
              </span>
              <span>
                <strong>{systemHealth.collectionCounts?.auditLogs ?? 0}</strong> audit entries
              </span>
            </div>
          </Card>
        )}
      </>
    );
  }

  const hotelPolicy = mergePolicyDefaults(values.pricingPolicy);
  const hotelCurrency = values.defaultCurrency ?? values.currency ?? 'PKR';

  return (
    <Card
      title={`Policies · ${hotel?.name || values.hotelName || 'Property'}`}
      subtitle="Changes persist to the database and synchronize booking & billing policies for new reservations."
    >
      <form className="portal-settings-form portal-settings-form--wide" onSubmit={onSave}>
        <label>
          Invoice prefix
          <input
            type="text"
            value={values.invoicePrefix ?? 'INV'}
            onChange={(e) => onChange('invoicePrefix', e.target.value.toUpperCase())}
          />
        </label>
        <label>
          Booking prefix
          <input
            type="text"
            value={values.bookingPrefix ?? 'BK'}
            onChange={(e) => onChange('bookingPrefix', e.target.value.toUpperCase())}
          />
        </label>
        <label>
          Currency (3-letter ISO)
          <input
            type="text"
            maxLength={3}
            value={hotelCurrency}
            onChange={(e) => onChange('defaultCurrency', e.target.value.toUpperCase())}
          />
        </label>
        <label>
          Check-in time (HH:MM)
          <input
            type="text"
            pattern="^([01]\d|2[0-3]):[0-5]\d$"
            value={values.checkInTime ?? '14:00'}
            onChange={(e) => onChange('checkInTime', e.target.value)}
          />
        </label>
        <label>
          Check-out time (HH:MM)
          <input
            type="text"
            pattern="^([01]\d|2[0-3]):[0-5]\d$"
            value={values.checkOutTime ?? '11:00'}
            onChange={(e) => onChange('checkOutTime', e.target.value)}
          />
        </label>
        <label className="portal-toggle">
          <input
            type="checkbox"
            checked={values.emailNotifications ?? true}
            onChange={(e) => onChange('emailNotifications', e.target.checked)}
          />
          Email notifications enabled
        </label>
        <label className="portal-toggle">
          <input
            type="checkbox"
            checked={values.requireSupervisorVerificationForHousekeeping ?? true}
            onChange={(e) => onChange('requireSupervisorVerificationForHousekeeping', e.target.checked)}
          />
          Require supervisor verification for housekeeping
        </label>
        <label className="portal-toggle">
          <input
            type="checkbox"
            checked={values.maintenanceAutoBlockRoom ?? true}
            onChange={(e) => onChange('maintenanceAutoBlockRoom', e.target.checked)}
          />
          Auto-block rooms on maintenance tickets
        </label>
        <label className="portal-toggle">
          <input
            type="checkbox"
            checked={values.allowWalkInCheckIn ?? true}
            onChange={(e) => onChange('allowWalkInCheckIn', e.target.checked)}
          />
          Allow front-desk walk-in check-in
        </label>

        <div className="portal-settings-full">
          <PricingPolicyEditor
            policy={hotelPolicy}
            currency={hotelCurrency}
            onChange={(nextPolicy) => {
              onChange('pricingPolicy', nextPolicy);
              onChange('taxRate', nextPolicy.standardTax.enabled ? nextPolicy.standardTax.rate : 0);
              onChange('serviceChargeRate', nextPolicy.serviceCharge.rate);
              onChange('resortFeePerNight', nextPolicy.resortFee.amount);
              onChange('cityTaxPerGuestNight', nextPolicy.cityTax.amount);
              onChange('bookingPolicy', {
                ...(values.bookingPolicy || {}),
                cancellationWindowHours: nextPolicy.cancellationFee.freeCancellationHours,
                cancellationFeePercent: nextPolicy.cancellationFee.percentage,
              });
            }}
          />
        </div>

        <div className="portal-form-actions">
          <Button type="submit" loading={saving}>
            Save settings
          </Button>
          {savedFlag && <span role="status">Saved</span>}
        </div>
      </form>
    </Card>
  );
};
