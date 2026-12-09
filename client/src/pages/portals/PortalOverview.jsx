import { Link } from 'react-router-dom';
import Button from '../../components/common/Button';
import Card from '../../components/common/Card';
import EmptyState from '../../components/common/EmptyState';
import LoadingSpinner from '../../components/common/LoadingSpinner';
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
    action={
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

  const currency = hotel?.currency || revenueReport?.currency || 'PKR';

  // ── 1. SUPER ADMIN DASHBOARD ────────────────────────────────────────────────
  if (role === ROLES.SUPER_ADMIN) {
    const chain = dashboard?.chain || {};
    const ops = dashboard?.operations || {};
    const hotels = dashboard?.hotels || [];
    const activity = dashboard?.recentActivity || [];

    return (
      <>
        <div className="portal-stats-grid portal-stats-grid--4 mb-4">
          <MetricTile
            label="Total Hotels"
            value={chain.totalHotels ?? hotels.length ?? 0}
            hint={`${chain.activeHotels ?? hotels.filter((h) => h.isActive !== false).length} active properties`}
          />
          <MetricTile
            label="Total Users"
            value={chain.totalUsers ?? 0}
            hint="Staff & admin accounts"
          />
          <MetricTile
            label="Total Bookings"
            value={chain.totalBookings ?? 0}
            hint={`${ops.openMaintenance ?? 0} open maintenance`}
          />
          <MetricTile
            label="Chain-Wide Revenue"
            value={formatMoney(revenueReport?.summary?.collectedRevenue ?? revenueReport?.summary?.netRevenue ?? 0, currency)}
            hint={systemHealth?.status ? `System: ${cleanLabel(systemHealth.status)}` : 'PKR collected'}
            tone="accent"
          />
        </div>

        <Card
          title="Hotel Overview"
          subtitle="Live property status across LuxuryStay Pakistan"
          action={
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
                    <th>Occupancy</th>
                    <th>Arrivals Today</th>
                    <th>Departures Today</th>
                    <th>Open Issues</th>
                  </tr>
                </thead>
                <tbody>
                  {hotels.map((h) => (
                    <tr key={h.hotelId}>
                      <td className="fw-semibold" style={{ color: 'var(--color-navy)' }}>
                        {h.hotelName}
                      </td>
                      <td>{h.city || '—'}</td>
                      <td>
                        {h.rooms?.occupied ?? 0}/{h.rooms?.total ?? 0} rooms ({h.rooms?.occupancyRate ?? 0}%)
                      </td>
                      <td>{h.bookings?.arrivalsToday ?? 0}</td>
                      <td>{h.bookings?.departuresToday ?? 0}</td>
                      <td>{h.operations?.openMaintenance ?? 0}</td>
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
            action={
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
    const bookings = dashboard?.bookings || {};
    const finance = dashboard?.finance || {};
    const hk = dashboard?.housekeeping || {};
    const mnt = dashboard?.maintenance || {};

    return (
      <>
        <div className="portal-stats-grid portal-stats-grid--4 mb-4">
          <MetricTile label="Total Rooms" value={rooms.total ?? 0} hint={`${rooms.occupancyRate ?? 0}% occupancy`} />
          <MetricTile label="Available Rooms" value={rooms.available ?? 0} hint="Ready for booking" tone="success" />
          <MetricTile label="Occupied Rooms" value={rooms.occupied ?? 0} hint={`${rooms.reserved ?? 0} reserved`} />
          <MetricTile
            label="Today's Arrivals"
            value={bookings.arrivalsToday ?? 0}
            hint={`${bookings.departuresToday ?? 0} departures today`}
          />
          <MetricTile
            label="Pending Bookings"
            value={bookings.pendingBookings ?? bookings.pending ?? 0}
            hint="Awaiting confirmation"
            tone={(bookings.pendingBookings ?? 0) > 0 ? 'warning' : undefined}
          />
          <MetricTile
            label="Pending Payments"
            value={finance.pendingPaymentsCount ?? 0}
            hint={`${formatMoney(finance.outstandingBalance ?? 0, currency)} balance due`}
            tone={(finance.pendingPaymentsCount ?? 0) > 0 ? 'warning' : undefined}
          />
          <MetricTile
            label="Pending Housekeeping"
            value={hk.pendingTasks ?? 0}
            hint={`${hk.awaitingVerification ?? 0} awaiting verification`}
          />
          <MetricTile
            label="Open Maintenance"
            value={mnt.open ?? 0}
            hint={`${mnt.blockingRooms ?? 0} blocking rooms`}
            tone={(mnt.blockingRooms ?? 0) > 0 ? 'warning' : undefined}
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
                <strong>{bookings.inHouse ?? 0} in-house →</strong>
              </Link>
              <Link to={`${portalBase}/rooms`} className="portal-quick-link">
                <span>Rooms & Availability</span>
                <strong>{rooms.available ?? 0} available →</strong>
              </Link>
              <Link to={`${portalBase}/billing`} className="portal-quick-link">
                <span>Invoices & Payments</span>
                <strong>{formatMoney(finance.collectedRevenue ?? 0, currency)} collected →</strong>
              </Link>
              <Link to={`${portalBase}/housekeeping`} className="portal-quick-link">
                <span>Housekeeping Tasks</span>
                <strong>{hk.pendingTasks ?? 0} pending →</strong>
              </Link>
            </div>
            <div className="portal-inline-stats">
              <span><strong>Today's Revenue:</strong> {formatMoney(finance.collectedRevenue ?? 0, currency)}</span>
              <span><strong>Room Care Issues:</strong> {hk.dirtyRooms ?? 0} dirty rooms</span>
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
              <MetricTile label="Today's Arrivals" value={fd.arrivalsToday ?? 0} hint="Ready for check-in" />
              <MetricTile label="Today's Departures" value={fd.departuresToday ?? 0} hint="Scheduled check-outs" />
              <MetricTile label="Available Rooms" value={fd.availableRooms ?? 0} hint={`${fd.occupiedRooms ?? 0} occupied`} tone="success" />
              {canBilling && (
                <MetricTile label="Pending Folios" value={fd.openInvoices ?? 0} hint="Invoices awaiting payment" />
              )}
            </>
          )}
          {hk && (
            <>
              <MetricTile label="My Pending Tasks" value={hk.myPendingTasks ?? 0} hint={`${hk.myInProgressTasks ?? 0} in progress`} />
              <MetricTile label="Dirty Rooms" value={hk.dirtyRooms ?? 0} hint="Needs cleaning" tone={hk.dirtyRooms > 0 ? 'warning' : undefined} />
              <MetricTile label="Clean Rooms" value={hk.cleanRooms ?? 0} hint="Ready for inspection" tone="success" />
            </>
          )}
          {ops && (
            <>
              <MetricTile label="Open Service Requests" value={ops.openServiceRequests ?? 0} hint="Guest service queue" />
              <MetricTile label="Open Maintenance" value={ops.openMaintenance ?? 0} hint={`${ops.blockingRooms ?? 0} blocking rooms`} />
              <MetricTile label="HK Verification Queue" value={ops.awaitingVerification ?? 0} hint="Completed by staff" />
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
  const summary = dashboard?.summary || {};
  const balance = dashboard?.financial?.outstandingBalance ?? 0;
  const upcoming = dashboard?.upcomingBookings || [];

  return (
    <>
      <div className="portal-stats-grid portal-stats-grid--4 mb-4">
        <MetricTile label="Upcoming Stays" value={summary.upcomingBookings ?? upcoming.length ?? 0} />
        <MetricTile label="Active Stay" value={summary.inHouseStays ?? 0} tone="success" />
        <MetricTile label="Past Stays" value={summary.completedStays ?? 0} />
        <MetricTile
          label="Balance Due"
          value={formatMoney(balance, currency)}
          tone={balance > 0 ? 'warning' : 'success'}
        />
      </div>

      <div className="portal-two-col">
        <Card
          title="Your Stays & Quick Links"
          action={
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
                    <strong>{b.hotel?.name || 'LuxuryStay Reservation'}</strong>
                    <span className="portal-pill portal-pill--gold">{cleanLabel(b.status)}</span>
                  </div>
                  <div className="portal-muted">
                    Ref: {b.bookingNumber} · {b.roomType?.name || 'Room'}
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
