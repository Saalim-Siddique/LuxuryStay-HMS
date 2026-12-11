import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiAlertCircle,
  FiArrowRight,
  FiCheck,
  FiCheckCircle,
  FiInfo,
  FiPrinter,
} from 'react-icons/fi';
import {
  Badge,
  Breadcrumb,
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingSpinner,
  Select,
  Textarea,
} from '../../components';
import { BookingSummary, DateRangeSelector, PublicLayout, SeoHead } from '../../components/public';
import { useAuth } from '../../context/AuthContext';
import { useBrand } from '../../context/BrandContext';
import { STATIC_SITE_CONFIG } from '../../data/public/siteContent';
import { bookingService, hotelService, roomTypeService } from '../../services';
import { ROLES } from '../../utils/constants';
import { calcNights, formatCurrency, formatDate } from '../../utils/formatters';
import { formatFullAddress, getDefaultStayDates, normalizePublicHotel } from '../../utils/publicHelpers';

const ADULTS_OPTIONS = [1, 2, 3, 4, 5, 6].map((n) => ({
  value: String(n),
  label: `${n} ${n === 1 ? 'Adult' : 'Adults'}`,
}));

const CHILDREN_OPTIONS = [0, 1, 2, 3, 4].map((n) => ({
  value: String(n),
  label: n === 0 ? 'No Children' : `${n} ${n === 1 ? 'Child' : 'Children'}`,
}));

/**
 * BookingPage – Live reservation workflow backed by availability checks, guest auth, and /api/v1/bookings.
 */
const BookingPage = () => {
  const [searchParams] = useSearchParams();
  return <BookingFlow key={searchParams.toString()} searchParams={searchParams} />;
};

const BookingFlow = ({ searchParams }) => {
  const { user, login, registerGuest } = useAuth();
  const { brand } = useBrand();
  const siteConfig = STATIC_SITE_CONFIG;
  const [defaults] = useState(() => getDefaultStayDates(14, 3));
  const bookingCopy = siteConfig.pageCopy.bookingPage;
  const bookingSeo = siteConfig.seo.pages.booking;

  const [hotels, setHotels] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [selectedHotelSlug, setSelectedHotelSlug] = useState(searchParams.get('hotel') || '');
  const [selectedRoomSlug, setSelectedRoomSlug] = useState(searchParams.get('room') || '');
  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || defaults.checkIn);
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || defaults.checkOut);
  const [adults, setAdults] = useState(() => {
    const paramGuests = Number(searchParams.get('guests'));
    return paramGuests > 0 ? Math.min(6, paramGuests) : 2;
  });
  const [childrenCount, setChildrenCount] = useState(0);

  const [authMode, setAuthMode] = useState('register'); // 'register' | 'login'
  const [guestForm, setGuestForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    specialRequests: '',
    acceptedTerms: false,
  });

  const [availRaw, setAvailRaw] = useState({
    key: '',
    remainingRooms: 0,
    pricing: null,
    error: '',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  useEffect(() => {
    let active = true;
    const loadCatalog = async () => {
      setLoadingCatalog(true);
      setCatalogError('');
      try {
        const [hotelsRes, roomTypesRes] = await Promise.all([
          hotelService.getPublic({ limit: 100 }),
          roomTypeService.getPublic({ limit: 100 }),
        ]);
        if (!active) return;

        const normalized = (hotelsRes.items || []).map((h) =>
          normalizePublicHotel(h, roomTypesRes.items || [])
        );
        const eligibleHotels = normalized.filter((h) => h.rooms.length > 0);
        setHotels(eligibleHotels);

        if (eligibleHotels.length > 0) {
          const hotelParam = searchParams.get('hotel') || '';
          const initialHotel =
            eligibleHotels.find(
              (h) =>
                h.slug === hotelParam ||
                String(h.id) === hotelParam ||
                String(h._id) === hotelParam
            ) || eligibleHotels[0];
          setSelectedHotelSlug(initialHotel.slug);
          const roomParam = searchParams.get('room') || '';
          const initialRoom =
            initialHotel.rooms.find(
              (r) =>
                r.slug === roomParam ||
                String(r.id) === roomParam ||
                String(r._id) === roomParam
            ) || initialHotel.rooms[0];
          setSelectedRoomSlug(initialRoom?.slug || '');
        }
      } catch (err) {
        if (!active) return;
        setCatalogError(err?.message || 'Unable to load booking catalog.');
      } finally {
        if (active) setLoadingCatalog(false);
      }
    };
    loadCatalog();
    return () => {
      active = false;
    };
  }, [searchParams, reloadTick]);

  // Pre-fill guest details when already signed in as a guest
  useEffect(() => {
    if (user?.role === ROLES.GUEST) {
      setGuestForm((prev) => ({
        ...prev,
        firstName: user.firstName || user.fullName?.split(' ')[0] || prev.firstName,
        lastName: user.lastName || user.fullName?.split(' ').slice(1).join(' ') || prev.lastName,
        email: user.email || prev.email,
        phone: user.phone || prev.phone,
      }));
    }
  }, [user]);

  const selectedHotel = useMemo(
    () => hotels.find((h) => h.slug === selectedHotelSlug) || hotels[0] || null,
    [hotels, selectedHotelSlug]
  );

  const hotelRooms = useMemo(() => selectedHotel?.rooms || [], [selectedHotel]);

  const selectedRoom = useMemo(
    () => hotelRooms.find((r) => r.slug === selectedRoomSlug) || hotelRooms[0] || null,
    [hotelRooms, selectedRoomSlug]
  );

  const totalGuests = adults + childrenCount;
  const nights = calcNights(checkIn, checkOut);
  const datesValid = Boolean(checkIn && checkOut && nights > 0);
  const capacityOk = selectedRoom ? totalGuests <= Number(selectedRoom.maxOccupancy || 1) : false;

  const availRequestKey =
    selectedHotel && selectedRoom && datesValid
      ? `${selectedHotel.id}:${selectedRoom.id}:${checkIn}:${checkOut}:${adults}:${childrenCount}`
      : '';

  const availState = !availRequestKey
    ? { loading: false, remainingRooms: 0, pricing: null, error: '' }
    : availRaw.key === availRequestKey
      ? { loading: false, ...availRaw }
      : { loading: true, remainingRooms: 0, pricing: null, error: '' };

  // Live availability and server-calculated estimated pricing
  useEffect(() => {
    if (!availRequestKey) {
      return;
    }

    let active = true;

    bookingService
      .checkAvailability({
        hotelId: selectedHotel.id,
        roomTypeId: selectedRoom.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        adults,
        children: childrenCount,
        limit: 50,
      })
      .then((res) => {
        if (!active) return;
        const rooms = res.items || [];
        const remainingRooms = res.meta?.totalCount ?? rooms.length;
        const pricing = rooms[0]?.estimatedPricing || null;
        setAvailRaw({ key: availRequestKey, remainingRooms, pricing, error: '' });
      })
      .catch((err) => {
        if (!active) return;
        setAvailRaw({
          key: availRequestKey,
          remainingRooms: 0,
          pricing: null,
          error: err?.message || 'Unable to check availability.',
        });
      });

    return () => {
      active = false;
    };
  }, [availRequestKey, selectedHotel, selectedRoom, checkIn, checkOut, adults, childrenCount]);

  const hotelOptions = useMemo(
    () =>
      hotels.map((h) => ({
        value: h.slug,
        label: `${h.name} — ${h.address?.city || ''}, ${h.address?.country || ''}`,
      })),
    [hotels]
  );

  const roomOptions = useMemo(
    () =>
      hotelRooms.map((r) => ({
        value: r.slug,
        label: `${r.name} (${formatCurrency(r.basePrice, selectedHotel?.currency || 'USD')}/night · max ${r.maxOccupancy} guests)`,
      })),
    [hotelRooms, selectedHotel]
  );

  const handleHotelChange = (e) => {
    const nextSlug = e.target.value;
    setSelectedHotelSlug(nextSlug);
    const nextHotel = hotels.find((h) => h.slug === nextSlug);
    setSelectedRoomSlug(nextHotel?.rooms?.[0]?.slug || '');
    setErrors((prev) => ({ ...prev, stay: '' }));
  };

  const handleGuestChange = (field, value) => {
    setGuestForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const isGuestSignedIn = user?.role === ROLES.GUEST;
  const isStaffSignedIn = Boolean(user && user.role !== ROLES.GUEST);
  const isAvailable = datesValid && capacityOk && availState.remainingRooms > 0 && !availState.error;

  const validateForm = () => {
    const nextErrors = {};
    if (!datesValid) nextErrors.checkOut = 'Check-out date must be at least one night after check-in.';
    if (!capacityOk) {
      nextErrors.stay = `Selected suite supports up to ${selectedRoom?.maxOccupancy || 1} guests.`;
    } else if (availState.remainingRooms <= 0) {
      nextErrors.stay = availState.error || 'No rooms of this suite category are available for those dates.';
    }

    if (!isGuestSignedIn) {
      if (authMode === 'register') {
        if (!guestForm.firstName.trim()) nextErrors.firstName = 'First name is required.';
        if (!guestForm.lastName.trim()) nextErrors.lastName = 'Last name is required.';
        if (!guestForm.password || guestForm.password.length < 8 || !/[A-Za-z]/.test(guestForm.password) || !/\d/.test(guestForm.password)) {
          nextErrors.password = 'Password must be 8+ characters with at least one letter and one number.';
        }
      } else if (!guestForm.password) {
        nextErrors.password = 'Enter your guest account password to sign in.';
      }
      if (!guestForm.email.trim()) {
        nextErrors.email = 'Email address is required.';
      }
    }

    if (!guestForm.acceptedTerms) {
      nextErrors.acceptedTerms = 'Please acknowledge the reservation terms to continue.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || isStaffSignedIn) return;
    if (!validateForm()) {
      toast.error('Please review highlighted fields before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      if (!isGuestSignedIn) {
        if (authMode === 'register') {
          await registerGuest({
            firstName: guestForm.firstName.trim(),
            lastName: guestForm.lastName.trim(),
            email: guestForm.email.trim().toLowerCase(),
            password: guestForm.password,
            ...(guestForm.phone.trim() ? { phone: guestForm.phone.trim() } : {}),
          });
        } else {
          await login(guestForm.email.trim().toLowerCase(), guestForm.password, 'guest');
        }
      }

      const created = await bookingService.create({
        hotelId: selectedHotel.id,
        roomTypeId: selectedRoom.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        adults,
        children: childrenCount,
        ...(guestForm.specialRequests.trim()
          ? { specialRequests: guestForm.specialRequests.trim() }
          : {}),
      });

      setConfirmedBooking(created);
      toast.success(`Reservation ${created.bookingNumber} recorded.`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast.error(err?.message || 'Unable to complete reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingCatalog) {
    return (
      <PublicLayout>
        <section className="ls-public-section">
          <div className="ls-public-container">
            <LoadingSpinner size="md" showLabel label="Loading reservation options…" />
          </div>
        </section>
      </PublicLayout>
    );
  }

  if (catalogError) {
    return (
      <PublicLayout>
        <section className="ls-public-section">
          <div className="ls-public-container">
            <ErrorState message={catalogError} onRetry={() => setReloadTick((t) => t + 1)} />
          </div>
        </section>
      </PublicLayout>
    );
  }

  if (!selectedHotel || !selectedRoom) {
    const hotelCatalogEmpty = hotels.length === 0;
    return (
      <PublicLayout>
        <section className="ls-public-section">
          <div className="ls-public-container">
            <EmptyState
              title={hotelCatalogEmpty ? 'No active hotels configured' : 'No published room types for this hotel'}
              description={
                hotelCatalogEmpty
                  ? 'There are currently no active properties available for public booking.'
                  : 'This hotel is active, but it has no published room types available for reservations.'
              }
              action={{ label: 'Return Home', to: '/' }}
            />
          </div>
        </section>
      </PublicLayout>
    );
  }

  const brandName = brand?.brandName || siteConfig.brand.name;
  const pageSeoTitle = confirmedBooking
    ? `Folio ${confirmedBooking.bookingNumber} — ${brandName}`
    : `Book Your Stay — ${brandName}`;

  return (
    <PublicLayout>
      <SeoHead title={pageSeoTitle} description={bookingSeo.description} />
      <section className="ls-public-page-banner">
        <div className="ls-public-container">
          <Breadcrumb
            items={[
              { label: 'Home', to: '/' },
              { label: 'Hotels', to: '/hotels' },
              { label: confirmedBooking ? 'Confirmation Folio' : 'Reservation' },
            ]}
            className="mb-3"
          />

          <div className="d-flex flex-wrap align-items-end justify-content-between gap-3">
            <div>
              <span className="ls-eyebrow">{bookingCopy.eyebrow || 'Direct Booking'}</span>
              <h1 className="ls-public-page-banner__title">
                {confirmedBooking
                  ? bookingCopy.confirmedTitle || 'Reservation Confirmed'
                  : bookingCopy.title || 'Complete Your Reservation'}
              </h1>
              <p className="ls-public-page-banner__desc">
                {confirmedBooking
                  ? bookingCopy.confirmedSubtitle ||
                    'Your stay has been saved to your guest portal with full rate details.'
                  : bookingCopy.subtitle ||
                    'Choose your hotel, room type, stay dates, and guest details with live availability verification.'}
              </p>
            </div>

            <Badge variant="gold" size="md">
              {bookingCopy.badgeLabel || 'Live Availability · Direct Rates'}
            </Badge>
          </div>
        </div>
      </section>

      <section className="ls-public-section ls-public-section--ivory ls-public-section--compact">
        <div className="ls-public-container">
          {confirmedBooking ? (
            <div className="row justify-content-center">
              <div className="col-lg-9">
                <div className="ls-public-folio-confirmation">
                  <div className="d-flex flex-wrap align-items-start justify-content-between gap-4 pb-4 mb-4 border-bottom" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div>
                      <div className="d-inline-flex align-items-center gap-2 text-success fw-semibold mb-2" style={{ fontSize: 'var(--text-sm)' }}>
                        <FiCheckCircle size={18} aria-hidden="true" />
                        <span>Reservation Saved ({confirmedBooking.status})</span>
                      </div>
                      <h2 className="font-display mb-1" style={{ fontSize: '2rem', color: 'var(--color-navy)' }}>
                        {confirmedBooking.hotel?.name || selectedHotel.name}
                      </h2>
                      <p className="text-slate mb-0" style={{ fontSize: 'var(--text-sm)' }}>
                        {formatFullAddress(selectedHotel)}
                      </p>
                    </div>

                    <div className="text-md-end">
                      <div className="ls-eyebrow">Booking Number</div>
                      <div className="font-display fw-semibold text-navy" style={{ fontSize: '1.65rem', letterSpacing: '0.02em' }}>
                        {confirmedBooking.bookingNumber}
                      </div>
                      <div className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>
                        Prepared for {confirmedBooking.guest?.fullName || `${guestForm.firstName} ${guestForm.lastName}`}
                      </div>
                    </div>
                  </div>

                  <div className="row g-4 mb-4">
                    <div className="col-md-6">
                      <h3 className="h6 text-uppercase ls-eyebrow mb-3" style={{ color: 'var(--color-navy)' }}>
                        Stay Itinerary
                      </h3>
                      <div className="d-flex flex-column gap-2" style={{ fontSize: 'var(--text-sm)' }}>
                        <div>
                          <span className="text-slate">Suite:</span>{' '}
                          <strong className="text-navy">{confirmedBooking.roomType?.name || selectedRoom.name}</strong>
                        </div>
                        <div>
                          <span className="text-slate">Check-in:</span>{' '}
                          <strong className="text-navy">{formatDate(confirmedBooking.checkInDate)}</strong>
                        </div>
                        <div>
                          <span className="text-slate">Check-out:</span>{' '}
                          <strong className="text-navy">{formatDate(confirmedBooking.checkOutDate)}</strong>
                        </div>
                        <div>
                          <span className="text-slate">Duration &amp; Guests:</span>{' '}
                          <strong className="text-navy">
                            {confirmedBooking.totalNights} nights · {confirmedBooking.adults} adults
                            {confirmedBooking.children > 0 ? `, ${confirmedBooking.children} children` : ''}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <h3 className="h6 text-uppercase ls-eyebrow mb-3" style={{ color: 'var(--color-navy)' }}>
                        Server-Calculated Folio
                      </h3>
                      <div className="ls-public-price-rows">
                        <div className="ls-public-price-row">
                          <span>Room Charges ({confirmedBooking.totalNights} nights)</span>
                          <span>{formatCurrency(confirmedBooking.subtotal, confirmedBooking.currency)}</span>
                        </div>
                        {Number(confirmedBooking.serviceChargeAmount || 0) > 0 && (
                          <div className="ls-public-price-row">
                            <span>
                              Service Charge (
                              {confirmedBooking.pricingSnapshot?.breakdown?.serviceCharge?.effectiveRate ?? 0}%)
                            </span>
                            <span>
                              {formatCurrency(confirmedBooking.serviceChargeAmount, confirmedBooking.currency)}
                            </span>
                          </div>
                        )}
                        {Number(confirmedBooking.resortFeeAmount || 0) > 0 && (
                          <div className="ls-public-price-row">
                            <span>Resort Fee</span>
                            <span>
                              {formatCurrency(confirmedBooking.resortFeeAmount, confirmedBooking.currency)}
                            </span>
                          </div>
                        )}
                        {Number(confirmedBooking.cityTaxAmount || 0) > 0 && (
                          <div className="ls-public-price-row">
                            <span>City Tax</span>
                            <span>
                              {formatCurrency(confirmedBooking.cityTaxAmount, confirmedBooking.currency)}
                            </span>
                          </div>
                        )}
                        {Number(confirmedBooking.discountAmount || 0) > 0 && (
                          <div className="ls-public-price-row ls-public-price-row--discount">
                            <span>Discount</span>
                            <span>
                              −{formatCurrency(confirmedBooking.discountAmount, confirmedBooking.currency)}
                            </span>
                          </div>
                        )}
                        {(Number(confirmedBooking.taxRate || 0) > 0 ||
                          Number(confirmedBooking.taxAmount || 0) > 0) && (
                          <div className="ls-public-price-row">
                            <span>Standard Tax ({confirmedBooking.taxRate}%)</span>
                            <span>{formatCurrency(confirmedBooking.taxAmount, confirmedBooking.currency)}</span>
                          </div>
                        )}
                        <div className="ls-public-price-row ls-public-price-row--total">
                          <span>Total Due at Property</span>
                          <span>{formatCurrency(confirmedBooking.totalAmount, confirmedBooking.currency)}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
                    <Button
                      variant="outline"
                      size="md"
                      leftIcon={<FiPrinter />}
                      onClick={() => window.print()}
                    >
                      Print Folio
                    </Button>

                    <Link to="/guest/bookings" className="ls-btn ls-btn--primary ls-btn--md">
                      <span>View in Guest Portal</span>
                      <FiArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <div className="row g-5 align-items-start">
                <div className="col-lg-7">
                  {/* Step 1: Stay Configuration */}
                  <div className="bg-white border p-4 p-md-5 mb-4" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                    <span className="ls-eyebrow">Step 01</span>
                    <h2 className="font-display mt-1 mb-4" style={{ fontSize: '1.65rem', color: 'var(--color-navy)' }}>
                      Sanctuary, Suite &amp; Dates
                    </h2>

                    <div className="row g-3 mb-3">
                      <div className="col-12">
                        <Select
                          label="Selected Hotel Property"
                          options={hotelOptions}
                          value={selectedHotel.slug}
                          onChange={handleHotelChange}
                          placeholder=""
                          required
                        />
                      </div>

                      <div className="col-12">
                        <Select
                          label="Suite or Room Category"
                          options={roomOptions}
                          value={selectedRoom.slug}
                          onChange={(e) => {
                            setSelectedRoomSlug(e.target.value);
                            setErrors((prev) => ({ ...prev, stay: '' }));
                          }}
                          placeholder=""
                          required
                        />
                      </div>
                    </div>

                    <DateRangeSelector
                      checkIn={checkIn}
                      checkOut={checkOut}
                      onCheckInChange={(val) => {
                        setCheckIn(val);
                        setErrors((prev) => ({ ...prev, checkOut: '', stay: '' }));
                      }}
                      onCheckOutChange={(val) => {
                        setCheckOut(val);
                        setErrors((prev) => ({ ...prev, checkOut: '', stay: '' }));
                      }}
                      checkOutError={errors.checkOut}
                      className="mb-3"
                    />

                    <div className="row g-3 mb-3">
                      <div className="col-sm-6">
                        <Select
                          label="Adults"
                          options={ADULTS_OPTIONS}
                          value={String(adults)}
                          onChange={(e) => {
                            setAdults(Number(e.target.value));
                            setErrors((prev) => ({ ...prev, stay: '' }));
                          }}
                          placeholder=""
                          required
                        />
                      </div>

                      <div className="col-sm-6">
                        <Select
                          label="Children"
                          options={CHILDREN_OPTIONS}
                          value={String(childrenCount)}
                          onChange={(e) => {
                            setChildrenCount(Number(e.target.value));
                            setErrors((prev) => ({ ...prev, stay: '' }));
                          }}
                          placeholder=""
                        />
                      </div>
                    </div>

                    {datesValid && (
                      <div
                        className="p-3 border d-flex align-items-start gap-2"
                        role="status"
                        style={{
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: availState.loading
                            ? 'var(--bg-surface-subtle)'
                            : isAvailable
                              ? 'var(--color-success-bg)'
                              : 'var(--color-danger-bg)',
                          borderColor: availState.loading
                            ? 'var(--border-subtle)'
                            : isAvailable
                              ? 'var(--color-success-border)'
                              : 'var(--color-danger-border)',
                          color: availState.loading
                            ? 'var(--text-secondary)'
                            : isAvailable
                              ? 'var(--color-success)'
                              : 'var(--color-danger)',
                          fontSize: 'var(--text-xs)',
                        }}
                      >
                        {availState.loading ? (
                          <span>Checking live availability…</span>
                        ) : isAvailable ? (
                          <>
                            <FiCheck size={15} className="flex-shrink-0 mt-1" aria-hidden="true" />
                            <span>
                              {availState.remainingRooms}{' '}
                              {availState.remainingRooms === 1 ? 'suite' : 'suites'} available · Max capacity{' '}
                              {selectedRoom.maxOccupancy} guests.
                            </span>
                          </>
                        ) : (
                          <>
                            <FiAlertCircle size={15} className="flex-shrink-0 mt-1" aria-hidden="true" />
                            <span>
                              {errors.stay ||
                                availState.error ||
                                (!capacityOk
                                  ? `Maximum occupancy is ${selectedRoom.maxOccupancy} guests.`
                                  : 'No rooms available for the selected dates.')}
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Step 2: Guest Account & Preferences */}
                  <div className="bg-white border p-4 p-md-5" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                    <span className="ls-eyebrow">Step 02</span>
                    <h2 className="font-display mt-1 mb-3" style={{ fontSize: '1.65rem', color: 'var(--color-navy)' }}>
                      {isGuestSignedIn ? 'Guest Account & Preferences' : 'Guest Account Details'}
                    </h2>

                    {isStaffSignedIn && (
                      <div
                        className="p-3 mb-4 border d-flex align-items-start gap-2"
                        style={{
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: 'var(--color-info-bg)',
                          borderColor: 'var(--color-info-border)',
                          color: 'var(--color-info)',
                          fontSize: 'var(--text-xs)',
                        }}
                      >
                        <FiInfo size={16} className="flex-shrink-0 mt-1" aria-hidden="true" />
                        <span>
                          You are currently signed in as staff ({user.roleLabel}). Create guest bookings from{' '}
                          <Link to="/staff/reservations" className="fw-semibold">
                            Staff Reservations
                          </Link>
                          .
                        </span>
                      </div>
                    )}

                    {!isGuestSignedIn && !isStaffSignedIn && (
                      <div className="d-flex gap-2 mb-4">
                        <Button
                          type="button"
                          size="sm"
                          variant={authMode === 'register' ? 'primary' : 'outline'}
                          onClick={() => {
                            setAuthMode('register');
                            setErrors({});
                          }}
                        >
                          New Guest Registration
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={authMode === 'login' ? 'primary' : 'outline'}
                          onClick={() => {
                            setAuthMode('login');
                            setErrors({});
                          }}
                        >
                          Existing Guest Sign In
                        </Button>
                      </div>
                    )}

                    <div className="row g-3">
                      {(isGuestSignedIn || authMode === 'register') && (
                        <>
                          <div className="col-sm-6">
                            <Input
                              label="First Name"
                              value={guestForm.firstName}
                              disabled={isGuestSignedIn}
                              onChange={(e) => handleGuestChange('firstName', e.target.value)}
                              error={errors.firstName}
                              required
                            />
                          </div>
                          <div className="col-sm-6">
                            <Input
                              label="Last Name"
                              value={guestForm.lastName}
                              disabled={isGuestSignedIn}
                              onChange={(e) => handleGuestChange('lastName', e.target.value)}
                              error={errors.lastName}
                              required
                            />
                          </div>
                        </>
                      )}

                      <div className="col-sm-6">
                        <Input
                          label="Email Address"
                          type="email"
                          value={guestForm.email}
                          disabled={isGuestSignedIn}
                          onChange={(e) => handleGuestChange('email', e.target.value)}
                          error={errors.email}
                          required
                        />
                      </div>

                      {(isGuestSignedIn || authMode === 'register') && (
                        <div className="col-sm-6">
                          <Input
                            label="Telephone Number (Optional)"
                            type="tel"
                            value={guestForm.phone}
                            disabled={isGuestSignedIn}
                            onChange={(e) => handleGuestChange('phone', e.target.value)}
                          />
                        </div>
                      )}

                      {!isGuestSignedIn && !isStaffSignedIn && (
                        <div className="col-12">
                          <Input
                            label={authMode === 'register' ? 'Create Account Password' : 'Account Password'}
                            type="password"
                            placeholder="Enter your password"
                            value={guestForm.password}
                            onChange={(e) => handleGuestChange('password', e.target.value)}
                            error={errors.password}
                            required
                          />
                        </div>
                      )}

                      <div className="col-12">
                        <Textarea
                          label="Bespoke Preferences & Special Requests"
                          placeholder="Dietary preferences, hypoallergenic bedding, arrival flight details…"
                          value={guestForm.specialRequests}
                          onChange={(e) => handleGuestChange('specialRequests', e.target.value)}
                          maxLength={500}
                          showCount
                          rows={3}
                        />
                      </div>

                      <div className="col-12 pt-2">
                        <label className="d-flex align-items-start gap-2 cursor-pointer" style={{ fontSize: 'var(--text-sm)' }}>
                          <input
                            type="checkbox"
                            checked={guestForm.acceptedTerms}
                            onChange={(e) => handleGuestChange('acceptedTerms', e.target.checked)}
                            style={{ width: '17px', height: '17px', marginTop: '2px', accentColor: 'var(--color-navy)' }}
                          />
                          <span>
                            {bookingCopy.termsText ||
                              'I confirm the stay dates and hotel cancellation policy for this reservation.'}
                          </span>
                        </label>
                        {errors.acceptedTerms && (
                          <div className="ls-field__error mt-2" role="alert">
                            <FiAlertCircle aria-hidden="true" />
                            <span>{errors.acceptedTerms}</span>
                          </div>
                        )}
                      </div>

                      <div className="col-12 pt-3">
                        <Button
                          type="submit"
                          variant="primary"
                          size="lg"
                          fullWidth
                          loading={submitting}
                          disabled={isStaffSignedIn || !isAvailable || availState.loading}
                          rightIcon={<FiArrowRight />}
                        >
                          {bookingCopy.submitButtonLabel || 'Confirm Reservation'}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sticky Right Summary */}
                <div className="col-lg-5 ls-public-sticky-panel">
                  <BookingSummary
                    hotel={selectedHotel}
                    room={selectedRoom}
                    checkIn={checkIn}
                    checkOut={checkOut}
                    adults={adults}
                    childrenCount={childrenCount}
                    pricing={availState.pricing}
                    loading={availState.loading}
                  />
                </div>
              </div>
            </form>
          )}
        </div>
      </section>
    </PublicLayout>
  );
};

export default BookingPage;
