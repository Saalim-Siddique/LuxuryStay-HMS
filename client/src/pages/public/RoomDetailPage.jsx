import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  FiAlertCircle,
  FiArrowRight,
  FiCheckCircle,
  FiCompass,
  FiHome,
  FiLayers,
  FiMaximize2,
  FiUsers,
} from 'react-icons/fi';
import {
  Badge,
  Breadcrumb,
  Button,
  EmptyState,
  ErrorState,
  LoadingSpinner,
  Select,
} from '../../components';
import {
  AmenityList,
  DateRangeSelector,
  HotelGallery,
  PriceDisplay,
  PublicLayout,
  RoomCard,
  SectionHeading,
  SeoHead,
} from '../../components/public';
import { STATIC_SITE_CONFIG } from '../../data/public/siteContent';
import { useBrand } from '../../context/BrandContext';
import { bookingService, hotelService, roomTypeService } from '../../services';
import { calcNights, formatCurrency } from '../../utils/formatters';
import { getDefaultStayDates, normalizePublicHotel } from '../../utils/publicHelpers';

const GUEST_OPTIONS = [
  { value: '1', label: '1 Guest' },
  { value: '2', label: '2 Guests' },
  { value: '3', label: '3 Guests' },
  { value: '4', label: '4 Guests' },
  { value: '5', label: '5 Guests' },
  { value: '6', label: '6 Guests' },
];

/**
 * RoomDetailPage – Suite specification, gallery, live availability check, and reservation launch.
 */
const RoomDetailPage = () => {
  const { hotelSlug, roomSlug } = useParams();
  const [searchParams] = useSearchParams();
  return (
    <RoomDetailView
      key={`${hotelSlug}-${roomSlug}-${searchParams.toString()}`}
      hotelSlug={hotelSlug}
      roomSlug={roomSlug}
      searchParams={searchParams}
    />
  );
};

const RoomDetailView = ({ hotelSlug, roomSlug, searchParams }) => {
  const navigate = useNavigate();
  const siteConfig = STATIC_SITE_CONFIG;
  const [defaults] = useState(() => getDefaultStayDates(14, 3));

  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || defaults.checkIn);
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || defaults.checkOut);
  const [guests, setGuests] = useState(Number(searchParams.get('guests')) || 2);

  const [hotelData, setHotelData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const [availRaw, setAvailRaw] = useState({
    key: '',
    remainingRooms: 0,
    estimatedPricing: null,
    error: '',
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      setNotFound(false);
      try {
        const rawHotel = await hotelService.getBySlug(hotelSlug);
        if (!active) return;
        if (!rawHotel) {
          setNotFound(true);
          return;
        }
        const hotelId = rawHotel.id || rawHotel._id;
        const rtRes = await roomTypeService.getPublic({ hotelId, limit: 100 });
        if (!active) return;
        const hotel = normalizePublicHotel(rawHotel, rtRes.items || []);
        const room = hotel.rooms.find(
          (r) => r.slug === roomSlug || String(r.id) === roomSlug || String(r._id) === roomSlug
        );
        if (!room) {
          setNotFound(true);
          return;
        }
        const siblingRooms = hotel.rooms.filter((r) => r.id !== room.id);
        setHotelData({ hotel, room, siblingRooms });
      } catch (err) {
        if (!active) return;
        if (err?.status === 404) setNotFound(true);
        else setError(err?.message || 'Unable to load suite details.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [hotelSlug, roomSlug, reloadTick]);

  const nights = calcNights(checkIn, checkOut);
  const dateValid = Boolean(checkIn && checkOut && nights > 0);
  const capacitySupported = hotelData ? guests <= Number(hotelData.room.maxOccupancy || 1) : true;

  const availRequestKey =
    hotelData && dateValid
      ? `${hotelData.hotel.id}:${hotelData.room.id}:${checkIn}:${checkOut}:${guests}`
      : '';

  const availState = !availRequestKey
    ? { loading: false, remainingRooms: 0, estimatedPricing: null, error: '' }
    : availRaw.key === availRequestKey
      ? { loading: false, ...availRaw }
      : { loading: true, remainingRooms: 0, estimatedPricing: null, error: '' };

  useEffect(() => {
    if (!availRequestKey) {
      return;
    }

    let active = true;

    bookingService
      .checkAvailability({
        hotelId: hotelData.hotel.id,
        roomTypeId: hotelData.room.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        adults: guests,
        limit: 50,
      })
      .then((res) => {
        if (!active) return;
        const rooms = res.items || [];
        const remainingRooms = res.meta?.totalCount ?? rooms.length;
        const estimatedPricing = rooms[0]?.estimatedPricing || null;
        setAvailRaw({
          key: availRequestKey,
          remainingRooms,
          estimatedPricing,
          error: '',
        });
      })
      .catch((err) => {
        if (!active) return;
        setAvailRaw({
          key: availRequestKey,
          remainingRooms: 0,
          estimatedPricing: null,
          error: err?.message || 'Unable to verify availability.',
        });
      });

    return () => {
      active = false;
    };
  }, [availRequestKey, hotelData, checkIn, checkOut, guests]);

  const { brand } = useBrand();
  const brandName = brand?.brandName || siteConfig.brand.name;
  const roomSeoTitle = hotelData
    ? hotelData.room?.seo?.title || `${hotelData.room.name} | ${hotelData.hotel.name} — ${brandName}`
    : brandName;
  const roomSeoDesc = hotelData
    ? hotelData.room?.seo?.description || hotelData.room.tagline || hotelData.room.description
    : '';

  if (loading) {
    return (
      <PublicLayout>
        <section className="ls-public-section">
          <div className="ls-public-container">
            <LoadingSpinner size="md" showLabel label="Loading suite profile…" />
          </div>
        </section>
      </PublicLayout>
    );
  }

  if (error) {
    return (
      <PublicLayout>
        <section className="ls-public-section">
          <div className="ls-public-container">
            <ErrorState message={error} onRetry={() => setReloadTick((t) => t + 1)} />
          </div>
        </section>
      </PublicLayout>
    );
  }

  if (notFound || !hotelData) {
    return (
      <PublicLayout>
        <section className="ls-public-section">
          <div className="ls-public-container">
            <EmptyState
              icon={<FiHome />}
              title="Suite Category Not Found"
              description="This accommodation could not be found. Browse the property’s remaining suites or return to the full collection."
              action={
                <div className="d-flex flex-wrap gap-2 justify-content-center">
                  {hotelSlug && (
                    <Link to={`/hotels/${hotelSlug}`} className="ls-btn ls-btn--outline ls-btn--sm">
                      View Hotel
                    </Link>
                  )}
                  <Link to="/hotels" className="ls-btn ls-btn--primary ls-btn--sm">
                    Browse All Hotels
                  </Link>
                </div>
              }
            />
          </div>
        </section>
      </PublicLayout>
    );
  }

  const { hotel, room, siblingRooms } = hotelData;
  const isAvailable = dateValid && capacitySupported && availState.remainingRooms > 0 && !availState.error;
  const canProceed = isAvailable && !availState.loading;

  const handleProceedToBooking = () => {
    if (!canProceed) return;
    const params = new URLSearchParams({
      hotel: hotel.id || hotel._id || hotel.slug,
      room: room.id || room._id || room.slug,
      checkIn,
      checkOut,
      guests: String(guests),
    });
    navigate(`/booking?${params.toString()}`);
  };

  const sqFeet = room.size ? Math.round(room.size * 10.764) : null;
  const pricing = availState.estimatedPricing;

  return (
    <PublicLayout>
      <SeoHead
        title={roomSeoTitle}
        description={roomSeoDesc}
        ogImage={hotelData?.room?.seo?.ogImage || hotelData?.room?.coverImage}
      />
      {/* Editorial Header */}
      <section className="ls-public-page-banner">
        <div className="ls-public-container">
          <Breadcrumb
            items={[
              { label: 'Home', to: '/' },
              { label: 'Hotels', to: '/hotels' },
              { label: hotel.name, to: `/hotels/${hotel.slug}` },
              { label: room.name },
            ]}
            className="mb-3"
          />

          <div className="d-flex flex-wrap align-items-end justify-content-between gap-4">
            <div>
              <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                <Badge variant="gold" size="sm">
                  {room.category}
                </Badge>
                <span className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>
                  {hotel.name} · {hotel.address?.city}, {hotel.address?.country}
                </span>
              </div>

              <h1 className="ls-public-page-banner__title">{room.name}</h1>
              <p className="ls-public-page-banner__desc">{room.tagline}</p>
            </div>

            <PriceDisplay
              label="Base Nightly Rate"
              amount={room.basePrice}
              currency={hotel.currency}
              size="lg"
            />
          </div>

          <HotelGallery
            key={room.slug}
            images={room.images}
            title={`${room.name} — ${hotel.name}`}
            className="mt-4"
          />
        </div>
      </section>

      {/* Suite Specifications + Live Availability Checker */}
      <section className="ls-public-section ls-public-section--ivory ls-public-section--compact">
        <div className="ls-public-container">
          <div className="row g-5 align-items-start">
            <div className="col-lg-7">
              <div className="row g-3 mb-4">
                <div className="col-6 col-sm-3">
                  <div className="bg-white border p-3 h-100" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                    <FiUsers size={16} className="text-gold-aa mb-2" aria-hidden="true" />
                    <div className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>Max Occupancy</div>
                    <div className="fw-semibold text-navy" style={{ fontSize: 'var(--text-sm)' }}>
                      {room.maxOccupancy} Guests
                    </div>
                  </div>
                </div>

                {room.size != null && (
                  <div className="col-6 col-sm-3">
                    <div className="bg-white border p-3 h-100" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                      <FiMaximize2 size={16} className="text-gold-aa mb-2" aria-hidden="true" />
                      <div className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>Interior Area</div>
                      <div className="fw-semibold text-navy" style={{ fontSize: 'var(--text-sm)' }}>
                        {room.size} m² {sqFeet ? `(${sqFeet} ft²)` : ''}
                      </div>
                    </div>
                  </div>
                )}

                {room.bedConfiguration && (
                  <div className="col-6 col-sm-3">
                    <div className="bg-white border p-3 h-100" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                      <FiLayers size={16} className="text-gold-aa mb-2" aria-hidden="true" />
                      <div className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>Bed Configuration</div>
                      <div className="fw-semibold text-navy" style={{ fontSize: 'var(--text-sm)' }}>
                        {room.bedConfiguration}
                      </div>
                    </div>
                  </div>
                )}

                {room.floorRange && (
                  <div className="col-6 col-sm-3">
                    <div className="bg-white border p-3 h-100" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                      <FiHome size={16} className="text-gold-aa mb-2" aria-hidden="true" />
                      <div className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>Location</div>
                      <div className="fw-semibold text-navy" style={{ fontSize: 'var(--text-sm)' }}>
                        {room.floorRange}
                      </div>
                    </div>
                  </div>
                )}

                <div className="col-6 col-sm-3">
                  <div className="bg-white border p-3 h-100" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                    <FiCompass size={16} className="text-gold-aa mb-2" aria-hidden="true" />
                    <div className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>View</div>
                    <div className="fw-semibold text-navy" style={{ fontSize: 'var(--text-sm)' }}>
                      {room.view}
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white border p-4 p-md-5 mb-4" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                <SectionHeading
                  eyebrow="Suite Profile"
                  title="Spatial Composition & Craft"
                  className="mb-3"
                />
                <p className="text-body mb-3" style={{ fontSize: 'var(--text-md)', lineHeight: 'var(--leading-relaxed)' }}>
                  {room.description || 'Thoughtfully appointed accommodation crafted for quiet comfort.'}
                </p>
                <p className="text-slate mb-0" style={{ fontSize: 'var(--text-sm)' }}>
                  Maximum occupancy: up to {room.maxOccupancy} total guests.
                </p>
              </div>

              {room.amenities?.length > 0 && (
                <div className="bg-white border p-4 p-md-5" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                  <SectionHeading
                    eyebrow="Suite Inclusions"
                    title="Amenities & Bespoke Services"
                    className="mb-4"
                  />
                  <AmenityList amenities={room.amenities} grouped />
                </div>
              )}
            </div>

            {/* Live Availability Search & Direct Booking Panel */}
            <aside className="col-lg-5 ls-public-sticky-panel" aria-label="Availability and reservation panel">
              <div className="ls-public-summary-card">
                <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                  <span className="ls-eyebrow">Live Availability</span>
                </div>

                <h2 className="font-display mb-4" style={{ fontSize: '1.5rem', color: 'var(--color-navy)' }}>
                  Stay Dates &amp; Rate Estimate
                </h2>

                <DateRangeSelector
                  checkIn={checkIn}
                  checkOut={checkOut}
                  onCheckInChange={setCheckIn}
                  onCheckOutChange={setCheckOut}
                  checkOutError={!dateValid ? 'Check-out must be after check-in.' : ''}
                  className="mb-3"
                />

                <div className="mb-4">
                  <Select
                    label="Total Guests"
                    options={GUEST_OPTIONS}
                    value={String(guests)}
                    onChange={(e) => setGuests(Number(e.target.value))}
                    placeholder=""
                  />
                </div>

                {dateValid && (
                  <div
                    className="p-3 mb-4 border d-flex align-items-start gap-2"
                    role="status"
                    style={{
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: availState.loading
                        ? 'var(--bg-surface-subtle)'
                        : isAvailable
                          ? 'var(--color-success-bg)'
                          : 'var(--color-warning-bg)',
                      borderColor: availState.loading
                        ? 'var(--border-subtle)'
                        : isAvailable
                          ? 'var(--color-success-border)'
                          : 'var(--color-warning-border)',
                      color: availState.loading
                        ? 'var(--text-secondary)'
                        : isAvailable
                          ? 'var(--color-success)'
                          : 'var(--color-warning)',
                      fontSize: 'var(--text-xs)',
                    }}
                  >
                    {availState.loading ? (
                      <span>Checking real-time room inventory…</span>
                    ) : isAvailable ? (
                      <>
                        <FiCheckCircle size={15} className="flex-shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <div className="fw-semibold">
                            Available for {nights} {nights === 1 ? 'night' : 'nights'}
                          </div>
                          <div>
                            {availState.remainingRooms}{' '}
                            {availState.remainingRooms === 1 ? 'suite' : 'suites'} available for your selected dates.
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <FiAlertCircle size={15} className="flex-shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <div className="fw-semibold">Unavailable</div>
                          <div>
                            {availState.error
                              ? availState.error
                              : !capacitySupported
                                ? `Maximum occupancy for this suite is ${room.maxOccupancy} guests.`
                                : 'No suites of this category are available for the selected dates.'}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {dateValid && pricing && (
                  <div className="ls-public-price-rows mb-4">
                    <div className="ls-public-price-row">
                      <span>
                        {formatCurrency(pricing.ratePerNight, pricing.currency)} × {pricing.totalNights} nights
                      </span>
                      <span className="fw-medium text-navy">
                        {formatCurrency(pricing.subtotal, pricing.currency)}
                      </span>
                    </div>
                    <div className="ls-public-price-row">
                      <span>Taxes ({pricing.taxRate}%)</span>
                      <span>{formatCurrency(pricing.taxAmount, pricing.currency)}</span>
                    </div>
                    <div className="ls-public-price-row ls-public-price-row--total">
                      <span>Server-Calculated Stay Total</span>
                      <span className="font-display" style={{ fontSize: '1.35rem' }}>
                        {formatCurrency(pricing.totalAmount, pricing.currency)}
                      </span>
                    </div>
                  </div>
                )}

                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={!canProceed}
                  onClick={handleProceedToBooking}
                  rightIcon={<FiArrowRight />}
                >
                  Proceed to Reservation
                </Button>

                <p className="text-slate text-center mt-3 mb-0" style={{ fontSize: 'var(--text-xs)' }}>
                  Check-in {hotel.checkInTime || '14:00'} · Check-out {hotel.checkOutTime || '11:00'}
                </p>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {siblingRooms.length > 0 && (
        <section className="ls-public-section ls-public-section--white ls-public-section--compact">
          <div className="ls-public-container">
            <SectionHeading
              eyebrow={hotel.name}
              title="Other Suites at This Sanctuary"
              action={
                <Link to={`/hotels/${hotel.slug}`} className="ls-btn ls-btn--outline ls-btn--sm">
                  <span>Back to Hotel Overview</span>
                </Link>
              }
            />

            <div className="d-flex flex-column gap-4">
              {siblingRooms.map((alt) => (
                <RoomCard
                  key={alt._id || alt.id}
                  room={alt}
                  hotelSlug={hotel.slug}
                  currency={hotel.currency}
                  stayParams={{
                    ...(dateValid ? { checkIn, checkOut } : {}),
                    guests: String(guests),
                  }}
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </PublicLayout>
  );
};

export default RoomDetailPage;
