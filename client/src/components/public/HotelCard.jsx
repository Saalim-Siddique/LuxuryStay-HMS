import { Link } from 'react-router-dom';
import { FiArrowRight, FiMapPin, FiStar } from 'react-icons/fi';
import PriceDisplay from './PriceDisplay';
import useCms from '../../hooks/useCms';
import {
  FALLBACK_HOTEL_IMAGE,
  applyImageFallback,
  formatHotelLocation,
} from '../../utils/publicHelpers';

/**
 * HotelCard – Editorial property card linking to `/hotels/:hotelSlug`.
 */
const HotelCard = ({ hotel, searchQueryString = '' }) => {
  const { getAmenityMeta } = useCms();
  const detailUrl = `/hotels/${hotel.slug}${searchQueryString ? `?${searchQueryString}` : ''}`;
  const location = formatHotelLocation(hotel);
  const previewAmenities = (hotel.amenities || []).slice(0, 3).map(getAmenityMeta);
  const coverImage = hotel.coverImage || hotel.images?.[0] || FALLBACK_HOTEL_IMAGE;
  const ratingText =
    hotel.reviewScore != null && Number(hotel.reviewScore) > 0
      ? Number(hotel.reviewScore).toFixed(2)
      : hotel.starRating
        ? `${hotel.starRating}.0 ★`
        : '5.0 ★';

  return (
    <article className="ls-public-hotel-card">
      <Link to={detailUrl} className="ls-public-hotel-card__media" aria-label={`Explore ${hotel.name}`}>
        <img
          src={coverImage}
          alt={`${hotel.name}${location ? ` in ${location}` : ''}`}
          className="ls-public-hotel-card__img"
          onError={applyImageFallback(FALLBACK_HOTEL_IMAGE)}
        />
        <span className="ls-public-hotel-card__tag">
          {hotel.propertyType || `${hotel.starRating || 5}-Star Sanctuary`}
        </span>
      </Link>

      <div className="ls-public-hotel-card__body">
        <div className="ls-public-hotel-card__meta">
          <span className="ls-public-hotel-card__location">
            <FiMapPin size={12} aria-hidden="true" />
            <span>{location || 'LuxuryStay Collection'}</span>
          </span>
          <span className="ls-public-hotel-card__rating" aria-label={`Rated ${ratingText}`}>
            <FiStar size={12} style={{ color: 'var(--color-gold-600)' }} aria-hidden="true" />
            <span>{ratingText}</span>
          </span>
        </div>

        <h3 className="ls-public-hotel-card__title">
          <Link to={detailUrl}>{hotel.name}</Link>
        </h3>

        <p className="ls-public-hotel-card__desc">{hotel.tagline || hotel.description}</p>

        {previewAmenities.length > 0 && (
          <div className="ls-public-hotel-card__amenities">
            {previewAmenities.map((item) => (
              <span key={item.key} className="ls-public-amenity-pill">
                {item.label}
              </span>
            ))}
          </div>
        )}

        <div className="ls-public-hotel-card__footer">
          <PriceDisplay
            label={hotel.startingPrice > 0 ? 'From' : 'Rates'}
            amount={hotel.startingPrice || 0}
            currency={hotel.currency || 'USD'}
            size="sm"
          />

          <Link to={detailUrl} className="ls-btn ls-btn--outline ls-btn--sm">
            <span>Explore</span>
            <FiArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
};

export default HotelCard;
