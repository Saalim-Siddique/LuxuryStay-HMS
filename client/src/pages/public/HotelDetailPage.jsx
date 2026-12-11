import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  FiArrowRight,
  FiCheck,
  FiClock,
  FiHome,
  FiMail,
  FiMapPin,
  FiPhone,
  FiStar,
} from 'react-icons/fi';
import {
  Badge,
  Breadcrumb,
  EmptyState,
  ErrorState,
  LoadingSpinner,
  ManagedImage,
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
import { STATIC_HOTEL_PAGE_CONFIG, STATIC_SITE_CONFIG } from '../../data/public/siteContent';
import { useBrand } from '../../context/BrandContext';
import {
  bookingService,
  feedbackService,
  hotelService,
  roomTypeService,
  serviceCatalogService,
} from '../../services';
import { calcNights, formatCurrency, formatDate } from '../../utils/formatters';
import {
  formatFullAddress,
  getDefaultStayDates,
  getImageUrl,
  normalizePublicHotel,
} from '../../utils/publicHelpers';

const GUEST_OPTIONS = [
  { value: '1', label: '1 Guest' },
  { value: '2', label: '2 Guests' },
  { value: '3', label: '3 Guests' },
  { value: '4', label: '4 Guests' },
  { value: '5', label: '5 Guests' },
];

/**
 * HotelDetailPage – Public hotel details, live rooms, business services, and verified reviews.
 */
const HotelDetailPage = () => {
  const { hotelSlug } = useParams();
  const [searchParams] = useSearchParams();

  const defaults = useMemo(() => getDefaultStayDates(14, 3), []);
  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || defaults.checkIn);
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || defaults.checkOut);
  const [guests, setGuests] = useState(searchParams.get('guests') || '2');

  const [hotel, setHotel] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [publicServices, setPublicServices] = useState([]);
  const [availabilityByRoomType, setAvailabilityByRoomType] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;

    const loadHotelDossier = async () => {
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
        const [roomTypesRes, feedbackRes, servicesRes] = await Promise.all([
          roomTypeService.getPublic({ hotelId, limit: 100 }),
          feedbackService.getPublic(hotelId, { limit: 10 }),
          serviceCatalogService.getPublic({ hotelId, limit: 100 }),
        ]);
        if (!active) return;

        const normalized = normalizePublicHotel(rawHotel, roomTypesRes.items || [], {
          averageRating: feedbackRes.averageRating,
          totalReviews: feedbackRes.totalReviews,
        });
        setHotel(normalized);
        setPublicServices(servicesRes.items || []);
        const sortedReviews = [...(feedbackRes.items || [])].sort(
          (a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured))
        );
        setReviews(sortedReviews);
      } catch (err) {
        if (!active) return;
        if (err?.status === 404) {
          setNotFound(true);
        } else {
          setError(err?.message || 'Unable to load hotel details.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadHotelDossier();
    return () => {
      active = false;
    };
  }, [hotelSlug, reloadTick]);

  // Live availability count per room type for selected stay dates
  useEffect(() => {
    if (!hotel?.id) return;
    const nights = calcNights(checkIn, checkOut);
    if (!checkIn || !checkOut || nights <= 0) {
      return;
    }

    let active = true;
    bookingService
      .checkAvailability({
        hotelId: hotel.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        adults: Number(guests) || 2,
        limit: 100,
      })
      .then(({ items }) => {
        if (!active) return;
        const counts = {};
        (hotel.rooms || []).forEach((rt) => {
          counts[rt.id || rt._id] = 0;
        });
        (items || []).forEach((room) => {
          const rtId = String(room.roomTypeId);
          counts[rtId] = (counts[rtId] || 0) + 1;
        });
        setAvailabilityByRoomType(counts);
      })
      .catch(() => {
        if (active) setAvailabilityByRoomType({});
      });

    return () => {
      active = false;
    };
  }, [hotel, checkIn, checkOut, guests]);

  const { brand } = useBrand();
  const hotelConfig = STATIC_HOTEL_PAGE_CONFIG;
  const brandName = brand?.brandName || STATIC_SITE_CONFIG.brand.name;
  const seoTitle =
    hotel?.seo?.title ||
    (hotel ? `${hotel.name} — ${brandName}` : brandName);
  const seoDescription =
    hotel?.seo?.description ||
    hotel?.tagline ||
    hotel?.description ||
    '';

  if (loading) {
    return (
      <PublicLayout>
        <SeoHead title={seoTitle} description={seoDescription} />
        <section className="ls-public-section">
          <div className="ls-public-container">
            <LoadingSpinner size="md" showLabel label="Loading hotel details…" />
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

  if (notFound || !hotel) {
    return (
      <PublicLayout>
        <section className="ls-public-section">
          <div className="ls-public-container">
            <EmptyState
              icon={<FiHome />}
              title="Hotel Not Found"
              description="The hotel you requested could not be found in our current collection."
              action={
                <Link to="/hotels" className="ls-btn ls-btn--primary ls-btn--sm">
                  Return to All Hotels
                </Link>
              }
            />
          </div>
        </section>
      </PublicLayout>
    );
  }

  const nights = calcNights(checkIn, checkOut);
  const stayParams = {
    ...(checkIn && nights > 0 ? { checkIn, checkOut } : {}),
    guests,
  };

  const primaryBookingRoom = hotel.rooms?.[0];
  const quickBookingUrl = `/booking?${new URLSearchParams({
    hotel: hotel.id || hotel._id || hotel.slug,
    ...(primaryBookingRoom
      ? { room: primaryBookingRoom.id || primaryBookingRoom._id || primaryBookingRoom.slug }
      : {}),
    ...stayParams,
  }).toString()}`;

  const orderedSections = hotelConfig.sections;
  const sidebarCfg = hotelConfig.sidebar;

  const renderSection = (sec) => {
    switch (sec.type) {
      case 'overview':
        return (
          <div
            key={sec.id}
            className="bg-white border p-4 p-md-5 mb-4"
            style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
          >
            <SectionHeading
              eyebrow={sec.eyebrow || 'About This Hotel'}
              title={sec.title || hotel.name}
              description={sec.description || undefined}
              className="mb-3"
            />
            <p className="text-body mb-3" style={{ fontSize: 'var(--text-md)', lineHeight: 'var(--leading-relaxed)' }}>
              {hotel.description || `A welcoming ${brandName} hotel designed for relaxed comfort.`}
            </p>
            {hotel.editorialStory && (
              <p className="text-slate mb-3" style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--leading-relaxed)' }}>
                {hotel.editorialStory}
              </p>
            )}
            {hotel.highlights?.length > 0 && (
              <ul className="list-unstyled d-grid gap-2 mt-3 mb-0">
                {hotel.highlights.map((item) => (
                  <li key={item} className="d-flex align-items-start gap-2 text-navy" style={{ fontSize: 'var(--text-sm)' }}>
                    <FiCheck size={15} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );

      case 'amenities':
        if (!hotel.amenities?.length) return null;
        return (
          <div
            key={sec.id}
            className="bg-white border p-4 p-md-5 mb-4"
            style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
          >
            <SectionHeading
              eyebrow={sec.eyebrow || 'Hotel Amenities'}
              title={sec.title || 'Included Amenities'}
              description={sec.description || undefined}
              className="mb-4"
            />
            <AmenityList amenities={hotel.amenities} grouped />
          </div>
        );

      case 'facilities': {
        if (publicServices.length === 0) return null;
        return (
          <div
            key={sec.id}
            className="bg-white border p-4 p-md-5 mb-4"
            style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
          >
            <SectionHeading
              eyebrow={sec.eyebrow || 'Dining, Spa & Facilities'}
              title={sec.title || 'On-Site Facilities & Services'}
              description={sec.description}
              className="mb-4"
            />

            <div className="row g-3">
              {publicServices.map((svc) => (
                <div key={svc.id} className="col-md-6">
                  <article className="border rounded p-3 h-100 d-flex flex-column" style={{ borderColor: 'var(--border-subtle)' }}>
                    {getImageUrl(svc.media || svc.image) && (
                      <div className="mb-3 overflow-hidden" style={{ borderRadius: 'var(--radius-sm)', aspectRatio: '16 / 9' }}>
                        <ManagedImage
                          src={svc.media || svc.image}
                          alt={svc.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      </div>
                    )}
                    <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                      <span className="ls-eyebrow">{svc.category}</span>
                      <span className="fw-semibold text-navy" style={{ fontSize: 'var(--text-xs)' }}>
                        {Number(svc.price) > 0
                          ? `${formatCurrency(svc.price, svc.currency)} · ${svc.unit}`
                          : 'Complimentary'}
                      </span>
                    </div>
                    <h3 className="font-display mb-1" style={{ fontSize: '1.15rem', color: 'var(--color-navy)' }}>
                      {svc.name}
                    </h3>
                    {svc.description && (
                      <p className="text-slate mb-2" style={{ fontSize: 'var(--text-xs)', lineHeight: 'var(--leading-relaxed)' }}>
                        {svc.description}
                      </p>
                    )}
                    {(svc.availabilityHours || svc.location) && (
                      <div className="mt-auto text-muted" style={{ fontSize: '0.72rem' }}>
                        {[svc.availabilityHours, svc.location].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </article>
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'rooms':
        return (
          <div key={sec.id} id="rooms" className="mb-5">
            <SectionHeading
              eyebrow={sec.eyebrow || 'Rooms & Suites'}
              title={sec.title || 'Choose Your Room'}
              description={
                sec.description || 'Pick your check-in and check-out dates to see live room availability.'
              }
              className="mb-4"
            />

            <div
              className="bg-white border p-4 mb-4"
              style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
            >
              <div className="row g-3 align-items-end">
                <div className="col-md-8">
                  <DateRangeSelector
                    checkIn={checkIn}
                    checkOut={checkOut}
                    onCheckInChange={setCheckIn}
                    onCheckOutChange={setCheckOut}
                    showNightsBadge={false}
                  />
                </div>
                <div className="col-md-4">
                  <Select
                    label="Party Size"
                    options={GUEST_OPTIONS}
                    value={guests}
                    onChange={(e) => setGuests(e.target.value)}
                    placeholder=""
                  />
                </div>
              </div>
            </div>

            {hotel.rooms.length === 0 ? (
              <EmptyState
                title="No rooms published yet"
                description="Room categories for this hotel will appear here once configured."
              />
            ) : (
              <div className="d-flex flex-column gap-4">
                {hotel.rooms.map((room) => (
                  <RoomCard
                    key={room._id || room.id}
                    room={room}
                    hotelSlug={hotel.slug}
                    currency={hotel.currency}
                    stayParams={stayParams}
                    availableCount={
                      nights > 0 ? (availabilityByRoomType[room.id || room._id] ?? null) : null
                    }
                  />
                ))}
              </div>
            )}
          </div>
        );

      case 'reviews':
        return (
          <div
            key={sec.id}
            className="bg-white border p-4 p-md-5"
            style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
          >
            <SectionHeading
              eyebrow={sec.eyebrow || 'Guest Reviews'}
              title={sec.title || 'Verified Guest Feedback'}
              description={
                sec.description ||
                (hotel.reviewCount > 0
                  ? `Rated ${Number(hotel.reviewScore).toFixed(2)} out of 5 across ${hotel.reviewCount} verified stays.`
                  : 'Verified reviews from checked-out guests appear here.')
              }
              className="mb-4"
            />

            {reviews.length === 0 ? (
              <p className="text-slate mb-0" style={{ fontSize: 'var(--text-sm)' }}>
                No published guest reviews yet for this hotel.
              </p>
            ) : (
              <div className="d-flex flex-column gap-4">
                {reviews.map((review) => (
                  <article
                    key={review.id || review._id}
                    className="pb-3 border-bottom"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                      <strong className="text-navy">{review.title}</strong>
                      <span className="d-inline-flex align-items-center gap-1 text-gold-aa fw-semibold" style={{ fontSize: 'var(--text-xs)' }}>
                        <FiStar size={12} aria-hidden="true" />
                        <span>{review.overallRating} / 5</span>
                      </span>
                    </div>
                    <p className="text-slate mb-2" style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--leading-relaxed)' }}>
                      {review.comment}
                    </p>
                    <div className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>
                      {review.guestDisplayName || 'Verified Guest'} ·{' '}
                      {review.createdAt ? formatDate(review.createdAt) : ''}
                    </div>
                    {review.managementReply && (
                      <div
                        className="mt-2 p-3"
                        style={{
                          backgroundColor: 'var(--bg-surface-subtle)',
                          borderLeft: '2px solid var(--color-gold)',
                          fontSize: 'var(--text-xs)',
                        }}
                      >
                        <strong className="d-block text-navy mb-1">Hotel Response</strong>
                        <span>{review.managementReply}</span>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <PublicLayout>
      <SeoHead
        title={seoTitle}
        description={seoDescription}
        ogImage={hotel.seo?.ogImage || hotel.coverImage}
      />

      {/* Property Header */}
      <section className="ls-public-page-banner">
        <div className="ls-public-container">
          <Breadcrumb
            items={[
              { label: 'Home', to: '/' },
              { label: 'Hotels', to: '/hotels' },
              { label: hotel.name },
            ]}
            className="mb-3"
          />

          <div className="d-flex flex-wrap align-items-end justify-content-between gap-4">
            <div>
              <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                <Badge variant="gold" size="sm">
                  {hotel.propertyType}
                </Badge>
                <span
                  className="d-inline-flex align-items-center gap-1 fw-medium text-navy"
                  style={{ fontSize: 'var(--text-xs)' }}
                >
                  <FiStar size={12} className="text-gold-aa" aria-hidden="true" />
                  <span>
                    {hotel.reviewCount > 0
                      ? `${Number(hotel.reviewScore).toFixed(2)} (${hotel.reviewCount} guest reviews)`
                      : `${hotel.starRating || 5}-Star Hotel`}
                  </span>
                </span>
              </div>

              <h1 className="ls-public-page-banner__title">{hotel.name}</h1>

              {hotel.tagline && (
                <p className="ls-public-page-banner__desc mb-2">{hotel.tagline}</p>
              )}

              <p className="d-flex align-items-center gap-2 text-slate mb-0" style={{ fontSize: 'var(--text-sm)' }}>
                <FiMapPin size={14} className="text-gold-aa flex-shrink-0" aria-hidden="true" />
                <span>{formatFullAddress(hotel)}</span>
              </p>
            </div>

            <div className="d-flex flex-wrap align-items-end gap-4">
              <PriceDisplay
                label="Rooms From"
                amount={hotel.startingPrice}
                currency={hotel.currency}
                size="lg"
              />
              <a href="#rooms" className="ls-btn ls-btn--outline ls-btn--md">
                <span>View Rooms</span>
              </a>
              <Link to={quickBookingUrl} className="ls-btn ls-btn--primary ls-btn--md">
                <span>Reserve Stay</span>
                <FiArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <HotelGallery
            key={hotel.slug}
            images={hotel.images}
            title={hotel.name}
            className="mt-4"
          />
        </div>
      </section>

      {/* Main Content + Sidebar */}
      <section className="ls-public-section ls-public-section--ivory ls-public-section--compact">
        <div className="ls-public-container">
          <div className="row g-5 align-items-start">
            <div className="col-lg-8">{orderedSections.map(renderSection)}</div>

            <aside className="col-lg-4 ls-public-sticky-panel" aria-label="Property reservation and policy summary">
              <div className="ls-public-summary-card mb-4">
                <span className="ls-eyebrow">{sidebarCfg.eyebrow || 'Direct Booking'}</span>
                <h2 className="font-display mt-1 mb-2" style={{ fontSize: '1.5rem', color: 'var(--color-navy)' }}>
                  {sidebarCfg.title || 'Plan Your Stay'}
                </h2>
                <p className="text-slate mb-4" style={{ fontSize: 'var(--text-sm)' }}>
                  {sidebarCfg.description || 'Book directly with live room availability and clear pricing.'}
                </p>

                <PriceDisplay
                  label="Nightly Rates Starting From"
                  amount={hotel.startingPrice}
                  currency={hotel.currency}
                  size="lg"
                  className="mb-4"
                />

                <div className="d-grid gap-2">
                  <Link to={quickBookingUrl} className="ls-btn ls-btn--primary ls-btn--lg ls-btn--full">
                    <span>Reserve at {hotel.name}</span>
                    <FiArrowRight size={16} aria-hidden="true" />
                  </Link>
                  <a href="#rooms" className="ls-btn ls-btn--outline ls-btn--md ls-btn--full">
                    <span>Compare {hotel.rooms.length} Room Types</span>
                  </a>
                </div>
              </div>

              <div
                className="bg-white border p-4"
                style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
              >
                <h3 className="h6 text-uppercase ls-eyebrow mb-3" style={{ color: 'var(--color-navy)' }}>
                  {sidebarCfg.infoCardTitle || 'Check-in & Hotel Information'}
                </h3>

                <div className="d-flex flex-column gap-3" style={{ fontSize: 'var(--text-sm)' }}>
                  <div className="d-flex align-items-start gap-2">
                    <FiClock size={15} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
                    <div>
                      <div className="fw-medium text-navy">Arrival &amp; Departure</div>
                      <div className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>
                        Check-in from {hotel.checkInTime || '14:00'} · Check-out until {hotel.checkOutTime || '11:00'}
                      </div>
                    </div>
                  </div>

                  {(hotel.policies?.cancellation || hotel.policies?.children || hotel.policies?.pets) && (
                    <div className="border-top pt-3 d-flex flex-column gap-2" style={{ borderColor: 'var(--border-subtle)', fontSize: 'var(--text-xs)' }}>
                      {hotel.policies?.cancellation && (
                        <div className="text-slate">
                          <strong className="text-navy">Cancellation:</strong> {hotel.policies.cancellation}
                        </div>
                      )}
                      {hotel.policies?.children && (
                        <div className="text-slate">
                          <strong className="text-navy">Children:</strong> {hotel.policies.children}
                        </div>
                      )}
                      {hotel.policies?.pets && (
                        <div className="text-slate">
                          <strong className="text-navy">Pets:</strong> {hotel.policies.pets}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="border-top pt-3 d-flex flex-column gap-2" style={{ borderColor: 'var(--border-subtle)', fontSize: 'var(--text-xs)' }}>
                    <div className="d-flex align-items-center gap-2 text-navy">
                      <FiPhone size={13} className="text-gold-aa" aria-hidden="true" />
                      <span>{hotel.phone}</span>
                    </div>
                    <div className="d-flex align-items-center gap-2 text-navy">
                      <FiMail size={13} className="text-gold-aa" aria-hidden="true" />
                      <span>{hotel.email}</span>
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

export default HotelDetailPage;
