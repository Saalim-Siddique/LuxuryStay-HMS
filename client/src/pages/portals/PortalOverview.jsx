import { Link } from 'react-router-dom';
import Button from '../../components/common/Button';
import Card from '../../components/common/Card';
import EmptyState from '../../components/common/EmptyState';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useBrand } from '../../context/BrandContext';
import { PERMISSION_GROUP_LABELS, ROLES, hasPermission } from '../../utils/constants';
import { cleanLabel, formatMoney } from './portalConfig';

const MetricTile = ({ label, value, hint, tone }) => (
  <div className="portal-stat-card">
    <div className="portal-stat-label">{label}</div>
    <div
      className="portal-stat-value"
      style={
        tone === 'warning'
          ? { color: 'var(--color-warning)' }
          : tone === 'success'
            ? { color: 'var(--color-success)' }
            : tone === 'accent'
              ? { color: 'var(--color-gold-dark)' }
              : undefined
      }
    >
      {value}
    </div>
    {hint ? <div className="portal-stat-hint">{hint}</div> : null}
  </div>
);

const NotificationsPanel = ({ notifications = [], portalBase, emptyText = 'All caught up — no unread updates.' }) => (
  <Card
    title="Important Notifications"
    actions={
      <Link to={`${portalBase}/notifications`} className="portal-inline-link">
        View all →
      </Link>
    }
  >
    {notifications.length === 0 ? (
      <div className="portal-muted py-3">{emptyText}</div>
    ) : (
      <div className="portal-activity-list">
        {notifications.slice(0, 5).map((n) => (
          <div key={n.id || n._id} className="portal-activity-item">
            <div className="d-flex justify-content-between gap-2">
              <strong style={{ fontSize: 'var(--text-sm)', color: 'var(--color-navy)' }}>
                {n.title || cleanLabel(n.type)}
              </strong>
              <span className={`portal-pill ${n.isRead ? '' : 'portal-pill--gold'}`}>
                {n.isRead ? 'Read' : 'New'}
              </span>
            </div>
            <div className="portal-muted">{n.message}</div>
          </div>
        ))}
      </div>
    )}
  </Card>
);

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const isRecordArray = (value) => Array.isArray(value) && value.every(isRecord);

const hasDashboardShape = (dashboard, role) => {
  if (!dashboard || typeof dashboard !== 'object' || Array.isArray(dashboard)) {
    return false;
  }

  if (role === ROLES.SUPER_ADMIN) {
    return isRecordArray(dashboard.hotelBreakdown) && isRecordArray(dashboard.recentActivity);
  }

  if (role === ROLES.GUEST) {
    return isRecordArray(dashboard.upcomingReservations?.items);
  }

  if (role === ROLES.STAFF && dashboard.permissionGroups != null) {
    return Array.isArray(dashboard.permissionGroups)
      && dashboard.permissionGroups.every((group) => typeof group === 'string');
  }

  return true;
};

const PortalOverview = ({
  role,
  user,
  hotel,
  dashboard,
  revenueReport,
  notifications = [],
  systemHealth,
  loading,
  error,
  onRetry,
  portalBase,
}) => {
  const { brand } = useBrand();
  const brandName = brand?.brandName || 'LuxuryStay';

  if (loading && !dashboard) {
    return (
      <Card>
        <LoadingSpinner size="md" showLabel label="Loading dashboard…" />
      </Card>
    );
  }

  if (error) {
    return (
      <EmptyState
        title="Unable to load dashboard"
        message={error}
        action={<Button onClick={onRetry}>Try again</Button>}
      />
    );
  }

  if (!hasDashboardShape(dashboard, role)) {
    return (
      <EmptyState
        title="Unable to load dashboard"
        message="Dashboard data is unavailable or invalid. Please try again."
        action={<Button onClick={onRetry}>Try again</Button>}
      />
    );
  }

  const currency = hotel?.currency || dashboard?.hotel?.currency || revenueReport?.currency || 'PKR';

  // ── 1. SUPER ADMIN DASHBOARD ────────────────────────────────────────────────
  if (role === ROLES.SUPER_ADMIN) {
    const ops = dashboard?.operations || {};
    const hotelSummary = dashboard?.hotels || {};
    const hotels = dashboard.hotelBreakdown;
    const activity = dashboard.recentActivity;

    return (
      <>
        <div className="portal-stats-grid portal-stats-grid--4 mb-4">
          <MetricTile
            label="Total Hotels"
            value={hotelSummary.total ?? 0}
            hint={`${hotelSummary.active ?? 0} active properties`}
          />
          <MetricTile
            label="Total Users"
            value={dashboard.totalUsers ?? 0}
            hint="Staff and guest accounts"
          />
          <MetricTile
            label="Total Bookings"
            value={dashboard.bookings?.allTimeTotal ?? dashboard.bookings?.totalInPeriod ?? 0}
            hint={`${ops.openMaintenanceTickets ?? 0} open maintenance`}
          />
          <MetricTile
            label="Chain-Wide Revenue"
            value={formatMoney(
              revenueReport?.summary?.netPaymentsReceived ??
              dashboard.financials?.netPaymentsReceived ??
              0,
              currency
            )}
            hint={
              systemHealth?.status
                ? `System: ${cleanLabel(systemHealth.status)}`
                : 'Net payments received'
            }
            tone="accent"
          />
        </div>

        <Card
          title="Hotel Overview"
          subtitle={`Live property status across ${brandName}`}
          actions={
            <Link to={`${portalBase}/hotels`} className="portal-inline-link">
              Manage hotels →
            </Link>
          }
          className="mb-4"
        >
          {hotels.length === 0 ? (
            <div className="portal-muted py-3">No hotels found yet.</div>
          ) : (
            <div className="table-responsive">
              <table className="table table-sm align-middle mb-0 ls-table-clean">
                <thead>
                  <tr>
                    <th>Hotel</th>
                    <th>City</th>
                    <th>Rooms</th>
                    <th>Current Occupancy</th>
                    <th>Bookings (30 days)</th>
                    <th>Net Payments (30 days)</th>
                  </tr>
                </thead>
                <tbody>
                  {hotels.map((h) => (
                    <tr key={h.hotelId}>
                      <td className="fw-semibold" style={{ color: 'var(--color-navy)' }}>
                        {h.name}
                      </td>
                      <td>{h.city || '—'}</td>
                      <td>{h.rooms ?? 0}</td>
                      <td>
                        {h.currentOccupancyRate ?? 0}%
                      </td>
                      <td>{h.bookingsInPeriod ?? 0}</td>
                      <td>{formatMoney(h.netPaymentsReceived ?? 0, h.currency || currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="portal-two-col">
          <Card
            title="Recent System Activity"
            actions={
              <Link to={`${portalBase}/settings`} className="portal-inline-link">
                Activity logs →
              </Link>
            }
          >
            {activity.length === 0 ? (
              <div className="portal-muted py-3">No recent activity recorded yet.</div>
            ) : (
              <div className="portal-activity-list">
                {activity.slice(0, 6).map((a) => (
                  <div key={a.id} className="portal-activity-item">
                    <div className="d-flex justify-content-between gap-2">
                      <strong style={{ fontSize: 'var(--text-sm)', color: 'var(--color-navy)' }}>
                        {cleanLabel(a.action)}
                      </strong>
                      <span className="portal-pill">{cleanLabel(a.actorRole || 'system')}</span>
                    </div>
                    <div className="portal-muted">
                      {a.actorEmail || 'System'} · {a.targetCollection || 'system'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <NotificationsPanel notifications={notifications} portalBase={portalBase} />
        </div>
      </>
    );
  }

  // ── 2. HOTEL ADMIN DASHBOARD ────────────────────────────────────────────────
  if (role === ROLES.HOTEL_ADMIN) {
    const rooms = dashboard?.rooms || {};
    const occupancy = dashboard?.occupancy || {};
    const bookings = dashboard?.bookings || {};
    const finance = dashboard?.financials || {};
    const hk = dashboard?.housekeeping || {};
    const mnt = dashboard?.maintenance || {};
    const pendingPaymentsCount = dashboard?.pendingPaymentsCount ?? 0;
    const pendingBookings = dashboard?.pendingBookings ?? 0;
    const dirtyRooms = hk.housekeepingReadiness?.dirty ?? 0;

    return (
      <>
        <div className="portal-stats-grid portal-stats-grid--4 mb-4">
          <MetricTile
            label="Total Rooms"
            value={rooms.totalActive ?? 0}
            hint={`${occupancy.currentOccupancyRate ?? 0}% occupancy`}
          />
          <MetricTile
            label="Available Rooms"
            value={rooms.available ?? 0}
            hint="Ready for booking"
            tone="success"
          />
          <MetricTile
            label="Occupied Rooms"
            value={rooms.occupied ?? 0}
            hint={`${rooms.reserved ?? 0} reserved`}
          />
          <MetricTile
            label="Today's Arrivals"
            value={dashboard?.arrivalsToday ?? 0}
            hint={`${dashboard?.departuresToday ?? 0} departures today`}
          />
          <MetricTile
            label="Pending Bookings"
            value={pendingBookings}
            hint="Awaiting confirmation"
            tone={pendingBookings > 0 ? 'warning' : undefined}
          />
          <MetricTile
            label="Pending Payments"
            value={pendingPaymentsCount}
            hint={`${formatMoney(finance.outstandingBalance ?? 0, currency)} balance due`}
            tone={pendingPaymentsCount > 0 ? 'warning' : undefined}
          />
          <MetricTile
            label="Pending Housekeeping"
            value={(hk.pending ?? 0) + (hk.inProgress ?? 0)}
            hint={`${hk.awaitingVerification ?? 0} awaiting verification`}
          />
          <MetricTile
            label="Open Maintenance"
            value={mnt.openBacklog ?? 0}
            hint={`${mnt.roomBlockingOpen ?? 0} blocking rooms`}
            tone={(mnt.roomBlockingOpen ?? 0) > 0 ? 'warning' : undefined}
          />
        </div>

        <div className="portal-two-col">
          <Card
            title="Daily Hotel Summary"
            subtitle={hotel?.name ? `${hotel.name} · Today's quick links` : "Today's quick actions"}
          >
            <div className="portal-quick-grid mb-3">
              <Link to={`${portalBase}/reservations`} className="portal-quick-link">
                <span>Manage Reservations</span>
                <strong>{bookings.activeNow ?? 0} active reservations →</strong>
              </Link>
              <Link to={`${portalBase}/rooms`} className="portal-quick-link">
                <span>Rooms & Availability</span>
                <strong>{rooms.available ?? 0} available →</strong>
              </Link>
              <Link to={`${portalBase}/billing`} className="portal-quick-link">
                <span>Invoices & Payments</span>
                <strong>{formatMoney(finance.netPaymentsReceived ?? 0, currency)} received →</strong>
              </Link>
              <Link to={`${portalBase}/housekeeping`} className="portal-quick-link">
                <span>Housekeeping Tasks</span>
                <strong>{(hk.pending ?? 0) + (hk.inProgress ?? 0)} pending →</strong>
              </Link>
            </div>
            <div className="portal-inline-stats">
              <span>
                <strong>Net Payments (30 days):</strong>{' '}
                {formatMoney(finance.netPaymentsReceived ?? 0, currency)}
              </span>
              <span>
                <strong>Room Care Issues:</strong> {dirtyRooms} dirty rooms
              </span>
            </div>
          </Card>

          <NotificationsPanel notifications={notifications} portalBase={portalBase} />
        </div>
      </>
    );
  }

  // ── 3. STAFF DASHBOARD (Permission-Filtered) ────────────────────────────────
  if (role === ROLES.STAFF) {
    const fd = dashboard?.frontDesk || null;
    const hk = dashboard?.housekeeping || null;
    const ops = dashboard?.operations || null;
    const groups = dashboard?.permissionGroups || user?.permissionGroups || [];
    const groupLabels = groups.map((g) => PERMISSION_GROUP_LABELS[g] || cleanLabel(g));

    const canBooking = hasPermission(user, 'bookings:read');
    const canBilling = hasPermission(user, 'invoices:read') || hasPermission(user, 'payments:read');
    const canHk = hasPermission(user, 'housekeeping:read') || hasPermission(user, 'housekeeping:write') || hasPermission(user, 'housekeeping:supervise');
    const canMnt = hasPermission(user, 'maintenance:read') || hasPermission(user, 'maintenance:write');
    const canServices = hasPermission(user, 'serviceRequests:read') || hasPermission(user, 'services:read');

    return (
      <>
        <div className="portal-permission-bar mb-3">
          <span className="portal-muted">Assigned Permission Groups:</span>
          {groupLabels.length > 0 ? (
            groupLabels.map((lbl) => (
              <span key={lbl} className="portal-pill portal-pill--gold">
                {lbl}
              </span>
            ))
          ) : (
            <span className="portal-pill">Custom Staff Access</span>
          )}
        </div>

        <div className="portal-stats-grid portal-stats-grid--4 mb-4">
          {fd && (
            <>
              <MetricTile label="Today's Arrivals" value={fd.arrivalsToday?.count ?? 0} hint="Ready for check-in" />
              <MetricTile label="Today's Departures" value={fd.departuresToday?.count ?? 0} hint="Scheduled check-outs" />
              <MetricTile
                label="Available Rooms"
                value={fd.currentOccupancy?.availableRooms ?? 0}
                hint={`${fd.currentOccupancy?.occupiedRooms ?? 0} occupied`}
                tone="success"
              />
              {canBooking && (
                <MetricTile
                  label="Pending Check-ins"
                  value={fd.pendingCheckIns ?? 0}
                  hint="Confirmed arrivals awaiting check-in"
                />
              )}
            </>
          )}
          {hk && (
            <>
              <MetricTile label="My Pending Tasks" value={hk.pendingTasks ?? 0} hint={`${hk.inProgressTasks ?? 0} in progress`} />
              <MetricTile
                label="Dirty Rooms"
                value={hk.roomCleaningProgress?.dirty ?? 0}
                hint="Needs cleaning"
                tone={hk.roomCleaningProgress?.dirty > 0 ? 'warning' : undefined}
              />
              <MetricTile
                label="Clean Rooms"
                value={hk.roomCleaningProgress?.clean ?? 0}
                hint="Ready for inspection"
                tone="success"
              />
            </>
          )}
          {ops && (
            <>
              <MetricTile
                label="Open Service Requests"
                value={ops.pendingServiceRequests ?? 0}
                hint="Guest service queue"
              />
              <MetricTile
                label="Open Maintenance"
                value={ops.openMaintenanceTickets ?? 0}
                hint={`${ops.maintenance?.roomBlockingOpen ?? 0} blocking rooms`}
              />
              <MetricTile
                label="HK Verification Queue"
                value={hk?.awaitingVerificationTasks ?? 0}
                hint="Completed by staff"
              />
            </>
          )}
        </div>

        <div className="portal-two-col">
          <Card title="Quick Actions" subtitle="Jump straight to your active daily work">
            <div className="portal-quick-grid">
              {canBooking && (
                <Link to={`${portalBase}/reservations`} className="portal-quick-link">
                  <span>Reservations & Check-In / Out</span>
                  <strong>Open desk →</strong>
                </Link>
              )}
              {canBilling && (
                <Link to={`${portalBase}/billing`} className="portal-quick-link">
                  <span>Invoices & Payments</span>
                  <strong>Open billing →</strong>
                </Link>
              )}
              {canHk && (
                <Link to={`${portalBase}/housekeeping`} className="portal-quick-link">
                  <span>Cleaning Tasks</span>
                  <strong>Open tasks →</strong>
                </Link>
              )}
              {canMnt && (
                <Link to={`${portalBase}/maintenance`} className="portal-quick-link">
                  <span>Maintenance Issues</span>
                  <strong>Open maintenance →</strong>
                </Link>
              )}
              {canServices && (
                <Link to={`${portalBase}/services`} className="portal-quick-link">
                  <span>Service Requests</span>
                  <strong>Open services →</strong>
                </Link>
              )}
              {!canBooking && !canHk && !canMnt && !canServices && !canBilling && (
                <div className="portal-muted">
                  Ask your Hotel Admin to assign a permission group (Front Desk, Housekeeping, or Operations) to unlock operational tools.
                </div>
              )}
            </div>
          </Card>

          <NotificationsPanel notifications={notifications} portalBase={portalBase} />
        </div>
      </>
    );
  }

  // ── 4. GUEST DASHBOARD ──────────────────────────────────────────────────────
  const upcomingReservations = dashboard.upcomingReservations;
  const upcoming = upcomingReservations.items;
  const balance = dashboard?.paymentBalance?.balanceDue ?? 0;

  return (
    <>
      <div className="portal-stats-grid portal-stats-grid--4 mb-4">
        <MetricTile label="Upcoming Stays" value={upcomingReservations.count ?? upcoming.length} />
        <MetricTile label="Active Stay" value={dashboard?.currentStay ? 1 : 0} tone="success" />
        <MetricTile label="Past Stays" value={dashboard?.pastStaysCount ?? 0} />
        <MetricTile
          label="Balance Due"
          value={formatMoney(balance, currency)}
          tone={balance > 0 ? 'warning' : 'success'}
        />
      </div>

      <div className="portal-two-col">
        <Card
          title="Your Stays & Quick Links"
          actions={
            <Link to={`${portalBase}/find-hotel`} className="portal-inline-link">
              Find a hotel →
            </Link>
          }
        >
          {upcoming.length > 0 ? (
            <div className="portal-activity-list mb-3">
              {upcoming.slice(0, 3).map((b) => (
                <div key={b.id || b._id} className="portal-activity-item">
                  <div className="d-flex justify-content-between gap-2">
                    <strong>{b.hotel?.name || `${brandName} Reservation`}</strong>
                    <span className="portal-pill portal-pill--gold">{cleanLabel(b.status)}</span>
                  </div>
                  <div className="portal-muted">
                    Ref: {b.bookingNumber} · {b.roomType || 'Room'}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="portal-muted mb-3">You have no upcoming stays booked right now.</div>
          )}

          <div className="portal-quick-grid">
            <Link to={`${portalBase}/bookings`} className="portal-quick-link">
              <span>My Bookings</span>
              <strong>View stays →</strong>
            </Link>
            <Link to={`${portalBase}/find-hotel`} className="portal-quick-link">
              <span>Book a Room</span>
              <strong>Find a hotel →</strong>
            </Link>
            <Link to={`${portalBase}/services`} className="portal-quick-link">
              <span>Request a Service</span>
              <strong>Spa & dining →</strong>
            </Link>
            <Link to={`${portalBase}/invoices`} className="portal-quick-link">
              <span>Invoices & Payments</span>
              <strong>View bills →</strong>
            </Link>
          </div>
        </Card>

        <NotificationsPanel notifications={notifications} portalBase={portalBase} />
      </div>
    </>
  );
};

export default PortalOverview;
