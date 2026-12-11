import Badge from '../../components/common/Badge';
import Card from '../../components/common/Card';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import Table from '../../components/tables/Table';
import { cleanLabel, formatMoney } from './portalConfig';

const GuestDetailsModal = ({
  isOpen,
  guest,
  bookings = [],
  loading,
  error,
  onClose,
}) => {
  if (!isOpen) return null;

  const fullName =
    guest?.fullName ||
    `${guest?.firstName || ''} ${guest?.lastName || ''}`.trim();

  return (
    <Modal
      isOpen
      title={guest ? `${fullName} · Guest Details` : 'Guest Details'}
      subtitle={guest?.email || ''}
      size="lg"
      onClose={onClose}
    >
      {loading ? (
        <LoadingSpinner label="Loading guest profile and reservation history…" />
      ) : error ? (
        <ErrorState message={error} />
      ) : guest ? (
        <>
          <div className="portal-form-grid mb-3">
            <div>
              <strong>Full name</strong>
              <div>{fullName || '—'}</div>
            </div>
            <div>
              <strong>Email</strong>
              <div>{guest.email || '—'}</div>
            </div>
            <div>
              <strong>Phone</strong>
              <div>{guest.phone || 'Not provided'}</div>
            </div>
            <div>
              <strong>Nationality</strong>
              <div>{guest.nationality || 'Not specified'}</div>
            </div>
            <div>
              <strong>ID document</strong>
              <div>
                {guest.idType
                  ? `${cleanLabel(guest.idType)}${guest.idNumber ? ` · ${guest.idNumber}` : ''}`
                  : 'Not provided'}
              </div>
            </div>
            <div>
              <strong>Portal account status</strong>
              <div>
                <Badge
                  status={guest.hasPortalAccess ? 'active' : 'inactive'}
                  label={
                    guest.portalAccountStatus ||
                    (guest.hasPortalAccess ? 'Portal Account Created' : 'No Portal Account')
                  }
                  size="sm"
                />
              </div>
            </div>
            <div>
              <strong>Portal account created</strong>
              <div>
                {guest.portalAccountCreatedAt
                  ? new Date(guest.portalAccountCreatedAt).toLocaleString()
                  : 'Not available'}
              </div>
            </div>
            <div>
              <strong>Total reservations</strong>
              <div>{guest.totalReservations ?? bookings.length}</div>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <strong>Associated hotels</strong>
              <div>
                {(guest.associatedHotels || []).map((hotel) => hotel.name).join(', ') ||
                  'No associated hotel'}
              </div>
            </div>
          </div>
          <Card title="Reservation history" subtitle="Stays linked to this guest profile">
            <Table
              data={bookings}
              columns={[
                { key: 'bookingNumber', label: 'Reservation' },
                {
                  key: 'hotelName',
                  label: 'Hotel',
                  render: (_v, rec) => rec.hotelName || rec.hotel?.name || '—',
                },
                {
                  key: 'checkInDate',
                  label: 'Check-in',
                  render: (v) => (v ? new Date(v).toLocaleDateString() : '—'),
                },
                {
                  key: 'checkOutDate',
                  label: 'Check-out',
                  render: (v) => (v ? new Date(v).toLocaleDateString() : '—'),
                },
                {
                  key: 'status',
                  label: 'Status',
                  render: (v) => <Badge status={String(v)} size="sm" />,
                },
                {
                  key: 'totalAmount',
                  label: 'Total',
                  render: (v, rec) => formatMoney(v, rec.currency),
                },
              ]}
              emptyTitle="No reservations"
              emptyMessage="This guest profile has no linked reservation history."
            />
          </Card>
        </>
      ) : (
        <EmptyState
          title="Guest record unavailable"
          message="The requested guest profile could not be found."
        />
      )}
    </Modal>
  );
};

export default GuestDetailsModal;
