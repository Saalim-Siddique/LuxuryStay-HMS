import { Link } from 'react-router-dom';
import { FiArrowRight, FiHome, FiMapPin, FiStar } from 'react-icons/fi';
import PriceDisplay from './PriceDisplay';
import { ManagedImage } from '../index';
import { AMENITY_MAP } from '../../data/public/amenities';
import { formatHotelLocation, getImageUrl } from '../../utils/publicHelpers';

const getStaticAmenityMeta = (key) =>
  AMENITY_MAP[key] || { key, label: key, category: 'Amenities', iconKey: 'check' };

/**
 * HotelCard – Editorial property card linking to `/hotels/:hotelSlug`.
 */
const HotelCard = ({ hotel, searchQueryString = '', showPrice = true }) => {
  const detailUrl = hotel.slug
    ? `/hotels/${hotel.slug}${searchQueryString ? `?${searchQueryString}` : ''}`
    : '/hotels';
  const location = formatHotelLocation(hotel);
  const previewAmenities = (hotel.amenities || []).slice(0, 3).map(getStaticAmenityMeta);
  const coverImage = getImageUrl(hotel.coverImage) || getImageUrl(hotel.images?.[0]);
  const hasRating =
    (hotel.reviewScore != null && Number(hotel.reviewScore) > 0) ||
    Number(hotel.starRating) > 0;
  const ratingText =
    hotel.reviewScore != null && Number(hotel.reviewScore) > 0
      ? Number(hotel.reviewScore).toFixed(2)
      : hotel.starRating
        ? `${hotel.starRating}.0 ★`
        : '';

  return (
    <article className="ls-public-hotel-card">
      {coverImage ? (
        <Link to={detailUrl} className="ls-public-hotel-card__media" aria-label={`Explore ${hotel.name}`}>
          <ManagedImage
            src={coverImage}
            alt={`${hotel.name}${location ? ` in ${location}` : ''}`}
            className="ls-public-hotel-card__img"
          />
          {(hotel.propertyType || hotel.starRating) && (
            <span className="ls-public-hotel-card__tag">
              {hotel.propertyType || `${hotel.starRating}-Star Sanctuary`}
            </span>
          )}
        </Link>
      ) : (
        <Link
          to={detailUrl}
          className="ls-public-hotel-card__media ls-public-hotel-card__media--empty"
          aria-label={`Explore ${hotel.name}`}
        >
          <span className="ls-public-hotel-card__empty-inner" aria-hidden="true">
            <FiHome size={26} />
            <span>No cover image</span>
          </span>
        </Link>
      )}

      <div className="ls-public-hotel-card__body">
        {hotel.propertyType || hotel.starRating ? (
          <span className="ls-eyebrow mb-2">
            {hotel.propertyType || `${hotel.starRating}-Star Sanctuary`}
          </span>
        ) : null}
        <div className="ls-public-hotel-card__meta">
          {location && (
            <span className="ls-public-hotel-card__location">
              <FiMapPin size={12} aria-hidden="true" />
              <span>{location}</span>
            </span>
          )}
          {hasRating && (
            <span className="ls-public-hotel-card__rating" aria-label={`Rated ${ratingText}`}>
              <FiStar size={12} style={{ color: 'var(--color-gold-600)' }} aria-hidden="true" />
              <span>{ratingText}</span>
            </span>
          )}
        </div>

        {hotel.name && (
          <h3 className="ls-public-hotel-card__title">
            <Link to={detailUrl}>{hotel.name}</Link>
          </h3>
        )}

        {(hotel.tagline || hotel.description) && (
          <p className="ls-public-hotel-card__desc">{hotel.tagline || hotel.description}</p>
        )}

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
          {showPrice && (
            <PriceDisplay
              label={hotel.startingPrice > 0 ? 'From' : 'Rates'}
              amount={hotel.startingPrice || 0}
              currency={hotel.currency || 'USD'}
              size="sm"
            />
          )}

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
