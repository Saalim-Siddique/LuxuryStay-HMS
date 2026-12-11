import { FiCalendar, FiCheckCircle, FiInfo, FiMapPin, FiUsers } from 'react-icons/fi';
import { Badge, ManagedImage } from '../index';
import { useBrand } from '../../context/BrandContext';
import { formatHotelLocation } from '../../utils/publicHelpers';
import { formatCurrency, formatDate } from '../../utils/formatters';

/**
 * BookingSummary – Sticky itemized stay summary displaying server-calculated rates, taxes, and totals.
 */
const BookingSummary = ({
  hotel,
  room,
  checkIn,
  checkOut,
  adults = 2,
  childrenCount = 0,
  pricing,
  loading = false,
  className = '',
}) => {
  const { brand } = useBrand();
  if (!hotel || !room) return null;

  const currency = pricing?.currency || hotel.currency || 'USD';
  const nights = pricing?.totalNights ?? pricing?.nights ?? 0;
  const nightlyRate = pricing?.ratePerNight ?? room.basePrice ?? 0;
  const roomSubtotal = pricing?.roomSubtotal ?? pricing?.subtotal ?? 0;
  const serviceChargeAmount = pricing?.serviceChargeAmount ?? 0;
  const resortFeeAmount = pricing?.resortFeeAmount ?? 0;
  const cityTaxAmount = pricing?.cityTaxAmount ?? 0;
  const discountAmount = pricing?.discountAmount ?? 0;
  const taxRate = pricing?.taxRate ?? hotel.taxRate ?? 0;
  const taxAmount = pricing?.taxAmount ?? 0;
  const totalAmount = pricing?.totalAmount ?? 0;
  const breakdown = pricing?.breakdown || null;
  const cancelPolicy = pricing?.cancellationPolicy || null;
  const totalGuests = (Number(adults) || 0) + (Number(childrenCount) || 0);

  return (
    <aside className={['ls-public-summary-card', className].filter(Boolean).join(' ')} aria-label="Reservation summary">
      <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
        <span className="ls-eyebrow">Reservation Folio</span>
        <Badge variant="gold" size="sm">
          Best Direct Rate
        </Badge>
      </div>

      <div className="ls-public-summary-hotel">
        {(room.coverImage || hotel.coverImage) ? (
          <ManagedImage
            src={room.coverImage || hotel.coverImage}
            alt={room.name || hotel.name}
            className="ls-public-summary-hotel__thumb"
          />
        ) : (
          <div
            className="ls-public-summary-hotel__thumb d-flex align-items-center justify-content-center border"
            style={{ backgroundColor: 'var(--color-ivory-100, #f5f2eb)', color: 'var(--text-muted)', fontSize: '0.68rem' }}
            aria-hidden="true"
          >
            No photo
          </div>
        )}
        <div className="min-w-0">
          <h3 className="font-display mb-1" style={{ fontSize: '1.15rem', color: 'var(--color-navy)' }}>
            {hotel.name}
          </h3>
          <div className="d-flex align-items-center gap-1 text-slate" style={{ fontSize: 'var(--text-xs)' }}>
            <FiMapPin size={12} className="text-gold-aa flex-shrink-0" aria-hidden="true" />
            <span>{formatHotelLocation(hotel)}</span>
          </div>
          <div className="mt-1 fw-medium" style={{ fontSize: 'var(--text-xs)', color: 'var(--color-navy)' }}>
            {room.name}
          </div>
        </div>
      </div>

      <div className="d-flex flex-column gap-2 pb-3 mb-3 border-bottom" style={{ borderColor: 'var(--border-subtle)', fontSize: 'var(--text-xs)' }}>
        <div className="d-flex align-items-center justify-content-between gap-2">
          <span className="d-inline-flex align-items-center gap-2 text-slate">
            <FiCalendar size={13} className="text-gold-aa" aria-hidden="true" />
            <span>Check-in</span>
          </span>
          <span className="fw-medium text-navy">
            {formatDate(checkIn)} · {hotel.checkInTime || '14:00'}
          </span>
        </div>

        <div className="d-flex align-items-center justify-content-between gap-2">
          <span className="d-inline-flex align-items-center gap-2 text-slate">
            <FiCalendar size={13} className="text-gold-aa" aria-hidden="true" />
            <span>Check-out</span>
          </span>
          <span className="fw-medium text-navy">
            {formatDate(checkOut)} · {hotel.checkOutTime || '11:00'}
          </span>
        </div>

        <div className="d-flex align-items-center justify-content-between gap-2">
          <span className="d-inline-flex align-items-center gap-2 text-slate">
            <FiUsers size={13} className="text-gold-aa" aria-hidden="true" />
            <span>Occupancy</span>
          </span>
          <span className="fw-medium text-navy">
            {totalGuests} {totalGuests === 1 ? 'Guest' : 'Guests'} · {nights} {nights === 1 ? 'Night' : 'Nights'}
          </span>
        </div>
      </div>

      {loading ? (
        <p className="text-slate mb-3" style={{ fontSize: 'var(--text-xs)' }}>
          Calculating live rate from server…
        </p>
      ) : pricing ? (
        <div className="ls-public-price-rows">
          <div className="ls-public-price-row">
            <span>
              {formatCurrency(nightlyRate, currency)} × {nights} {nights === 1 ? 'night' : 'nights'}
            </span>
            <span className="fw-medium text-navy">{formatCurrency(roomSubtotal, currency)}</span>
          </div>

          {serviceChargeAmount > 0 && (
            <div className="ls-public-price-row">
              <span>
                Service Charge ({breakdown?.serviceCharge?.effectiveRate ?? breakdown?.serviceCharge?.rate ?? 0}%)
                {breakdown?.serviceCharge?.taxable ? ' · Taxable' : ''}
              </span>
              <span>{formatCurrency(serviceChargeAmount, currency)}</span>
            </div>
          )}

          {resortFeeAmount > 0 && (
            <div className="ls-public-price-row">
              <span>
                Resort Fee ({breakdown?.resortFee?.units ?? nights}{' '}
                {breakdown?.resortFee?.basis === 'perGuestPerNight' ? 'guest-nights' : 'room-nights'})
                {breakdown?.resortFee?.taxable ? ' · Taxable' : ''}
              </span>
              <span>{formatCurrency(resortFeeAmount, currency)}</span>
            </div>
          )}

          {cityTaxAmount > 0 && (
            <div className="ls-public-price-row">
              <span>
                City Tax ({breakdown?.cityTax?.units ?? nights}{' '}
                {breakdown?.cityTax?.basis === 'perAdultPerNight'
                  ? 'adult-nights'
                  : breakdown?.cityTax?.basis === 'perChildPerNight'
                    ? 'child-nights'
                    : breakdown?.cityTax?.exemptChildren
                      ? 'adult-nights (children exempt)'
                      : 'guest-nights'}
                )
                {breakdown?.cityTax?.taxable ? ' · Taxable' : ''}
              </span>
              <span>{formatCurrency(cityTaxAmount, currency)}</span>
            </div>
          )}

          {discountAmount > 0 && (
            <div className="ls-public-price-row ls-public-price-row--discount">
              <span>Discount</span>
              <span>−{formatCurrency(discountAmount, currency)}</span>
            </div>
          )}

          {(taxRate > 0 || taxAmount > 0) && (
            <div className="ls-public-price-row">
              <span>Standard Tax ({taxRate}%)</span>
              <span>{formatCurrency(taxAmount, currency)}</span>
            </div>
          )}

          <div className="ls-public-price-row ls-public-price-row--total">
            <span>Estimated Stay Total</span>
            <span className="font-display" style={{ fontSize: '1.35rem' }}>
              {formatCurrency(totalAmount, currency)}
            </span>
          </div>
        </div>
      ) : (
        <p className="text-slate mb-3" style={{ fontSize: 'var(--text-xs)' }}>
          Select valid dates with an available room to view server-calculated pricing.
        </p>
      )}

      <div
        className="mt-4 pt-3 border-top d-flex flex-column gap-2"
        style={{ borderColor: 'var(--border-subtle)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}
      >
        <div className="d-flex align-items-start gap-2">
          <FiCheckCircle size={14} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
          <span>
            {cancelPolicy?.enabled && cancelPolicy?.percentage > 0
              ? `Free cancellation up to ${cancelPolicy.freeCancellationHours ?? 24}h before check-in; ${cancelPolicy.percentage}% fee (${cancelPolicy.basis === 'totalBookingAmount' ? 'total booking' : cancelPolicy.basis === 'discountedRoomSubtotal' ? 'discounted room subtotal' : 'room subtotal'}) applies thereafter.`
              : `Free cancellation up to ${cancelPolicy?.freeCancellationHours ?? 24}h before check-in per property policy.`}
          </span>
        </div>
        <div className="d-flex align-items-start gap-2">
          <FiInfo size={14} className="text-slate flex-shrink-0 mt-1" aria-hidden="true" />
          <span>Pricing is calculated authoritatively by the {brand?.brandName || 'LuxuryStay'} reservation server.</span>
        </div>
      </div>
    </aside>
  );
};

export default BookingSummary;
